// Despensa-ai — Supabase Edge Function: hyper-processor
// Contract: POST JSON { arquivo_base64, tipo_mime, nome_arquivo }
// Returns the frontend contract. Never writes to the database.

// PDFs seguem no modelo já testado. Fotos usam um modelo que recebe a imagem no tamanho original;
// se ele não estiver disponível na conta, a função cai para o seguinte da lista.
const PDF_MODEL = "gpt-4o-mini";
type Attempt = { model: string; detail?: "original" | "high"; effort?: string };
const PDF_ATTEMPTS: Attempt[] = [{ model: PDF_MODEL }];
const PHOTO_ATTEMPTS: Attempt[] = [
  { model: Deno.env.get("OPENAI_PHOTO_MODEL") || "gpt-6-luna", detail: "original", effort: "low" },
  { model: Deno.env.get("OPENAI_PHOTO_MODEL") || "gpt-6-luna", detail: "high", effort: "low" },
  { model: PDF_MODEL, detail: "high" },
];
const MAX_FILE_BYTES = 15 * 1024 * 1024;
const TOTAL_TIMEOUT_MS = 80_000;
const RETRY_UNTIL_MS = 35_000; // só faz a segunda leitura se ainda houver tempo

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
};
const units = ["kg", "g", "L", "ml", "un"] as const;

const productSchema = {
  type: "object", additionalProperties: false,
  properties: {
    descricao_original: { type: "string" },
    nome_normalizado: { type: "string" },
    marca: { type: "string" },
    quantidade: { type: "number" },
    conteudo_embalagem: { type: "number" },
    unidade: { type: "string", enum: [...units] },
    preco_unitario: { type: "number" },
    desconto: { type: "number" },
    valor_total: { type: "number" },
    confianca: { type: "number" },
  },
  required: ["descricao_original", "nome_normalizado", "marca", "quantidade", "conteudo_embalagem", "unidade", "preco_unitario", "desconto", "valor_total", "confianca"],
};
const invoiceSchema = {
  type: "object", additionalProperties: false,
  properties: {
    estabelecimento: { type: "string" },
    data_compra: { type: "string" },
    valor_total: { type: "number" },
    quantidade_itens_impressa: { type: "number" },
    confianca_leitura: { type: "number" },
    produtos: { type: "array", items: productSchema },
  },
  required: ["estabelecimento", "data_compra", "valor_total", "quantidade_itens_impressa", "confianca_leitura", "produtos"],
};

function reply(body: unknown, status = 200, stage = "complete", extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8", "X-Despensa-Stage": stage, ...extra },
  });
}
function log(stage: string, data: Record<string, unknown> = {}) {
  // Never log document contents, base64, JWTs, or secrets.
  console.log(JSON.stringify({ app: "despensa-ai", stage, ...data }));
}
function getPublishableKey(): string | null {
  const direct = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (direct) return direct;
  const raw = Deno.env.get("SUPABASE_PUBLISHABLE_KEYS");
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed === "string") return parsed;
    if (parsed && typeof parsed === "object") {
      const values = Object.values(parsed) as unknown[];
      const candidate = values.find((v) => typeof v === "string" && v.length > 20);
      return typeof candidate === "string" ? candidate : null;
    }
  } catch { /* not a JSON dictionary */ }
  return null;
}
function stripDataUrl(value: string) { return value.replace(/^data:[^,]*;base64,/i, "").replace(/\s/g, ""); }
function byteLength(b64: string) {
  const pad = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return Math.floor(b64.length * 3 / 4) - pad;
}
function outputText(data: any): string {
  if (typeof data?.output_text === "string" && data.output_text.trim()) return data.output_text;
  const parts: string[] = [];
  for (const item of data?.output ?? []) for (const c of item?.content ?? []) {
    if ((c?.type === "output_text" || c?.type === "text") && typeof c.text === "string") parts.push(c.text);
  }
  return parts.join("\n").trim();
}
function clamp(n: unknown) { return typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0; }
function normalize(raw: any) {
  const p = Array.isArray(raw?.produtos) ? raw.produtos : [];
  return {
    estabelecimento: typeof raw?.estabelecimento === "string" ? raw.estabelecimento : "",
    data_compra: typeof raw?.data_compra === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.data_compra) ? raw.data_compra : "",
    valor_total: Number.isFinite(raw?.valor_total) ? raw.valor_total : 0,
    quantidade_itens_impressa: Number.isInteger(raw?.quantidade_itens_impressa) && raw.quantidade_itens_impressa > 0 ? raw.quantidade_itens_impressa : 0,
    confianca_leitura: clamp(raw?.confianca_leitura),
    produtos: p.map((x: any) => ({
      descricao_original: typeof x?.descricao_original === "string" ? x.descricao_original : "",
      nome_normalizado: typeof x?.nome_normalizado === "string" ? x.nome_normalizado : "",
      marca: typeof x?.marca === "string" ? x.marca : "",
      quantidade: Number.isFinite(x?.quantidade) ? x.quantidade : 0,
      conteudo_embalagem: Number.isFinite(x?.conteudo_embalagem) ? x.conteudo_embalagem : 0,
      unidade: units.includes(x?.unidade) ? x.unidade : "un",
      preco_unitario: Number.isFinite(x?.preco_unitario) ? x.preco_unitario : 0,
      desconto: Number.isFinite(x?.desconto) ? x.desconto : 0,
      valor_total: Number.isFinite(x?.valor_total) ? x.valor_total : 0,
      confianca: clamp(x?.confianca),
    })),
  };
}

type Reading = ReturnType<typeof normalize>;
// Contas que a própria nota permite conferir: soma dos itens, quantidade de linhas e quantidade × preço.
function audit(x: Reading) {
  const sum = Math.round(x.produtos.reduce((a: number, p: any) => a + p.valor_total, 0) * 100) / 100;
  const difference = Math.round((sum - x.valor_total) * 100) / 100;
  const missing = x.quantidade_itens_impressa ? x.quantidade_itens_impressa - x.produtos.length : 0;
  const wrongLines = x.produtos.filter((p: any) => p.preco_unitario > 0 && Math.abs(p.quantidade * p.preco_unitario - p.desconto - p.valor_total) > Math.max(0.05, p.valor_total * 0.02)).map((p: any) => p.descricao_original);
  const score = (x.valor_total > 0 ? Math.abs(difference) / x.valor_total : 1) + Math.abs(missing) * 0.1 + wrongLines.length * 0.05;
  return { sum, difference, missing, wrongLines, score, ok: x.valor_total > 0 && Math.abs(difference) < 0.02 && !wrongLines.length };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ sucesso: false, erro: "Método não permitido. Use POST." }, 405, "method");

  const started = Date.now();
  let stage = "request";
  try {
    const auth = req.headers.get("authorization") || "";
    const token = auth.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!token) return reply({ sucesso: false, erro: "Sessão ausente. Entre novamente no aplicativo." }, 401, "auth_missing");

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const publicKey = getPublishableKey();
    if (!supabaseUrl || !publicKey) {
      log("configuration_error", { hasUrl: !!supabaseUrl, hasPublicKey: !!publicKey });
      return reply({ sucesso: false, erro: "Configuração padrão do Supabase indisponível na Edge Function." }, 500, "configuration");
    }
    stage = "auth";
    const authRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { apikey: publicKey, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!authRes.ok) {
      log("auth_rejected", { status: authRes.status });
      return reply({ sucesso: false, erro: "Sessão inválida ou expirada. Entre novamente." }, 401, "auth_rejected");
    }

    // Só quem pertence a uma residência usa a IA. A consulta vai com o token da pessoa, então a RLS decide o que ela vê.
    stage = "membership";
    const userId = (await authRes.json().catch(() => null))?.id;
    const memberRes = userId ? await fetch(`${supabaseUrl}/rest/v1/household_members?select=household_id&user_id=eq.${encodeURIComponent(userId)}&limit=1`, {
      headers: { apikey: publicKey, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
    }) : null;
    if (!memberRes?.ok) {
      log("membership_error", { status: memberRes?.status ?? null });
      return reply({ sucesso: false, erro: "Não foi possível confirmar sua residência. Tente novamente." }, 503, "membership_error");
    }
    const members = await memberRes.json().catch(() => []);
    if (!Array.isArray(members) || !members.length) {
      log("membership_rejected");
      return reply({ sucesso: false, erro: "Sua conta não está ligada a uma residência." }, 403, "membership_rejected");
    }

    stage = "parse_request";
    if (!(req.headers.get("content-type") || "").toLowerCase().includes("application/json"))
      return reply({ sucesso: false, erro: "O envio deve utilizar application/json." }, 415, stage);
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return reply({ sucesso: false, erro: "Corpo JSON inválido." }, 400, stage);
    const mime = body.tipo_mime;
    const filename = typeof body.nome_arquivo === "string" ? body.nome_arquivo : "documento";
    if (typeof body.arquivo_base64 !== "string" || !body.arquivo_base64.trim())
      return reply({ sucesso: false, erro: "O campo arquivo_base64 é obrigatório." }, 400, stage);
    if (!["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(mime))
      return reply({ sucesso: false, erro: "Formato não suportado. Envie PDF, JPG, PNG ou WEBP." }, 415, stage);
    const b64 = stripDataUrl(body.arquivo_base64);
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(b64) || b64.length % 4 === 1)
      return reply({ sucesso: false, erro: "O arquivo chegou com codificação Base64 inválida." }, 400, stage);
    const size = byteLength(b64);
    if (size <= 0) return reply({ sucesso: false, erro: "O arquivo está vazio." }, 400, stage);
    if (size > MAX_FILE_BYTES) return reply({ sucesso: false, erro: "Arquivo acima de 15 MB. Reduza o arquivo e tente novamente." }, 413, stage);

    const openAiKey = Deno.env.get("OPENAI_API_KEY");
    if (!openAiKey) return reply({ sucesso: false, erro: "A secret OPENAI_API_KEY não está configurada." }, 500, "configuration");

    stage = "openai_request";
    log("openai_request_started", { mime, bytes: size, filename: filename.slice(0, 100) });
    const prompt = `Transcreva este documento fiscal brasileiro (cupom NFC-e, DANFE, nota de supermercado ou recibo). É uma transcrição, não uma interpretação.

COMO LER O CUPOM: cada produto costuma ocupar duas linhas. A primeira traz número sequencial, código e descrição. A segunda traz quantidade, unidade, "x", preço unitário e, à direita, o total da linha. Associe cada descrição à linha de valores que vem logo ABAIXO dela, nunca à de outro produto. Siga a numeração (001, 002, 003...) sem pular nem juntar itens.

REGRAS:
- Extraia TODAS as linhas de produtos, inclusive repetidas.
- descricao_original: copie letra por letra o texto impresso, sem o número sequencial e sem o código. Se um trecho estiver ilegível, copie só o que dá para ler e reduza a confiança. Nunca complete com um produto provável.
- nome_normalizado: igual à descricao_original. Só expanda uma abreviação quando ela for inequívoca.
- quantidade: número de embalagens ou unidades compradas ("2,000UN x 2,29" é 2). Em produto vendido a peso ("0,365KG x 10,99"), quantidade é o peso cobrado (0.365), conteudo_embalagem é 1 e unidade é kg.
- conteudo_embalagem e unidade: peso ou volume de cada embalagem quando estiver impresso ("600ML" é 600 e ml). Sem essa informação, use 1 e un.
- preco_unitario: o valor depois do "x". valor_total: o total impresso da linha, já com desconto. desconto: o desconto da linha, ou 0.
- valor_total da nota: o total a pagar. quantidade_itens_impressa: o número em "QTDE. TOTAL DE ITENS", ou 0 se não aparecer.
- data_compra em YYYY-MM-DD, ou vazio se a data não aparecer. Não inclua tributos, pagamento ou troco como produtos.
- Antes de responder, confira: quantidade × preço bate com o total de cada linha, e a soma das linhas bate com o total da nota. Se não bater, releia. Não ajuste valores para fechar a conta.
- Se a imagem estiver ilegível, retorne produtos vazio em vez de inventar.`;

    const remaining = () => TOTAL_TIMEOUT_MS - (Date.now() - started);
    const attempts = mime === "application/pdf" ? PDF_ATTEMPTS : PHOTO_ATTEMPTS;
    let chosen = 0;
    let failure: Response | null = null;
    // Uma leitura. Troca de modelo só quando o pedido é recusado (modelo ou opção indisponível).
    const read = async (note = "", from = chosen): Promise<{ leitura: Reading; aiData: any } | null> => {
      for (let i = from; i < attempts.length; i++) {
        const { model, detail, effort } = attempts[i];
        const fileContent = mime === "application/pdf"
          ? { type: "input_file", filename: filename || "nota.pdf", file_data: `data:application/pdf;base64,${b64}` }
          : { type: "input_image", image_url: `data:${mime};base64,${b64}`, detail };
        const aiRes = await fetch("https://api.openai.com/v1/responses", {
          method: "POST",
          headers: { Authorization: `Bearer ${openAiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model, instructions: prompt,
            input: [{ role: "user", content: [...(note ? [{ type: "input_text", text: note }] : []), fileContent] }],
            text: { format: { type: "json_schema", name: "leitura_nota_fiscal", strict: true, schema: invoiceSchema } },
            ...(effort ? { reasoning: { effort } } : {}),
            store: false,
          }),
          signal: AbortSignal.timeout(Math.max(1_000, remaining())),
        });
        const aiText = await aiRes.text();
        let aiData: any = null;
        try { aiData = JSON.parse(aiText); } catch { /* invalid upstream body */ }
        if (!aiRes.ok) {
          const upstreamMessage = aiData?.error?.message || `OpenAI HTTP ${aiRes.status}`;
          log("openai_http_error", { model, detail, status: aiRes.status, message: String(upstreamMessage).slice(0, 500), elapsedMs: Date.now() - started });
          if ([400, 403, 404].includes(aiRes.status) && i < attempts.length - 1) continue;
          failure = reply({ sucesso: false, erro: `A OpenAI recusou o documento: ${upstreamMessage}` }, aiRes.status === 429 ? 429 : 502, "openai_error");
          return null;
        }
        chosen = i;
        const text = outputText(aiData);
        let parsed: any = null;
        try { parsed = JSON.parse(text); } catch { /* handled below */ }
        if (!parsed) {
          log("openai_invalid_output", { model, responseId: aiData?.id || null, status: aiData?.status || null, outputLength: text.length });
          failure = reply({ sucesso: false, erro: "A IA não devolveu uma leitura válida. Nenhuma compra foi registrada. Tente de novo." }, 502, "parse_openai_response");
          return null;
        }
        const leitura = normalize(parsed), check = audit(leitura);
        log("extraction_complete", { model, detail, retry: !!note, responseId: aiData?.id || null, productsCount: leitura.produtos.length, printedCount: leitura.quantidade_itens_impressa, invoiceTotal: leitura.valor_total, itemsTotal: check.sum, difference: check.difference, elapsedMs: Date.now() - started, usage: aiData?.usage || null });
        return { leitura, aiData };
      }
      return null;
    };

    let best = await read();
    if (!best) return failure ?? reply({ sucesso: false, erro: "Não foi possível ler o documento." }, 502, "openai_error");
    let check = audit(best.leitura);
    // As contas não fecham: pede uma releitura dizendo o que está errado e fica com a melhor das duas.
    if (!check.ok && mime !== "application/pdf" && best.leitura.produtos.length && Date.now() - started < RETRY_UNTIL_MS) {
      stage = "second_reading";
      const note = `Uma leitura anterior deste cupom tem erros. Soma dos itens: ${check.sum}. Total da nota: ${best.leitura.valor_total}. Itens lidos: ${best.leitura.produtos.length}${best.leitura.quantidade_itens_impressa ? ` de ${best.leitura.quantidade_itens_impressa}` : ""}. Leia de novo do zero, linha por linha, sem confiar na leitura anterior.`;
      const second = await read(note).catch(e => { log("second_reading_failed", { message: String((e as Error)?.message || e).slice(0, 200) }); return null; });
      if (second && second.leitura.produtos.length) { const c = audit(second.leitura); if (c.score < check.score) { best = second; check = c; } }
    }
    const { leitura, aiData } = best;
    if (!leitura.produtos.length)
      return reply({ sucesso: false, erro: "A IA não identificou itens legíveis neste documento. Tente enviar o PDF original ou uma foto mais nítida." }, 422, "no_products");

    return reply({
      sucesso: true,
      mensagem: "Leitura concluída. Revise os dados antes de registrar a compra.",
      leitura,
      conferencia: { ok: check.ok, soma_itens: check.sum, diferenca: check.difference, itens_faltando: check.missing, linhas_com_erro: check.wrongLines },
      uso: aiData?.usage || {},
      salvo_no_estoque: false,
      requer_confirmacao: true,
    }, 200, "complete", { "X-Despensa-Products": String(leitura.produtos.length), "X-Despensa-OpenAI-Request": String(aiData?.id || "unknown") });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const timedOut = /timeout|aborted/i.test(message);
    log("processing_error", { stage, message: message.slice(0, 500), elapsedMs: Date.now() - started });
    return reply({ sucesso: false, erro: timedOut ? "A análise excedeu o tempo limite. Tente novamente." : `Falha durante ${stage}: ${message}` }, timedOut ? 504 : 500, stage);
  }
});
