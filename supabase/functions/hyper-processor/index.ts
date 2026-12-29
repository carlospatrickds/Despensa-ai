// Despensa-ai — Supabase Edge Function: hyper-processor
// Contract: POST JSON { arquivo_base64, tipo_mime, nome_arquivo }
// Returns the frontend contract. Never writes to the database.

const MODEL = "gpt-4o-mini";
const MAX_FILE_BYTES = 15 * 1024 * 1024;
const OPENAI_TIMEOUT_MS = 75_000;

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
    confianca_leitura: { type: "number" },
    produtos: { type: "array", items: productSchema },
  },
  required: ["estabelecimento", "data_compra", "valor_total", "confianca_leitura", "produtos"],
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
    const prompt = `Leia integralmente este documento fiscal brasileiro (cupom NFC-e, DANFE, nota de supermercado ou recibo de compra). Extraia TODAS as linhas de produtos, preservando cada linha, inclusive produtos repetidos. Não invente informações. descricao_original deve reproduzir o texto impresso, inclusive abreviações. nome_normalizado só deve expandir abreviações quando houver evidência suficiente; caso contrário mantenha descrição próxima à original.\n\nquantidade significa número de embalagens/unidades compradas. conteudo_embalagem significa peso/volume de cada embalagem. Exemplo: 3 pacotes de 500 g => quantidade 3, conteudo_embalagem 500, unidade g. Para 1 UN sem peso informado => quantidade 1, conteudo_embalagem 1, unidade un. Para produto vendido a peso, use a quantidade/peso efetivamente cobrado, conteudo_embalagem 1 e unidade kg ou g conforme a nota. Se dado não estiver impresso ou legível, use 0 ou string vazia e reduza a confiança; nunca adivinhe.\n\nUse valores numéricos em reais. preco_unitario é preço por embalagem/unidade comercial; valor_total é o total cobrado pela linha após desconto; desconto é o desconto da linha. valor_total geral é o total a pagar. Não inclua tributos, forma de pagamento, troco nem serviços como produtos. Data em YYYY-MM-DD. Unidade exclusivamente kg, g, L, ml ou un. Confiança de 0 a 1. Se a imagem estiver ilegível, retorne produtos vazio em vez de inventar.`;
    const fileContent = mime === "application/pdf"
      ? { type: "input_file", filename: filename || "nota.pdf", file_data: `data:application/pdf;base64,${b64}` }
      : { type: "input_image", image_url: `data:${mime};base64,${b64}`, detail: "high" };

    const aiRes = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: `Bearer ${openAiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: MODEL,
        instructions: prompt,
        input: [{ role: "user", content: [fileContent] }],
        text: { format: { type: "json_schema", name: "leitura_nota_fiscal", strict: true, schema: invoiceSchema } },
        store: false,
      }),
      signal: AbortSignal.timeout(OPENAI_TIMEOUT_MS),
    });
    const aiText = await aiRes.text();
    let aiData: any = null;
    try { aiData = JSON.parse(aiText); } catch { /* invalid upstream body */ }
    if (!aiRes.ok) {
      const upstreamMessage = aiData?.error?.message || `OpenAI HTTP ${aiRes.status}`;
      log("openai_http_error", { status: aiRes.status, message: String(upstreamMessage).slice(0, 500), elapsedMs: Date.now() - started });
      return reply({ sucesso: false, erro: `A OpenAI recusou o documento: ${upstreamMessage}` }, aiRes.status === 429 ? 429 : 502, "openai_error");
    }
    stage = "parse_openai_response";
    const text = outputText(aiData);
    if (!text) {
      log("openai_empty_output", { responseId: aiData?.id || null, status: aiData?.status || null, elapsedMs: Date.now() - started });
      return reply({ sucesso: false, erro: "A IA recebeu o documento, mas não devolveu texto estruturado. Consulte os logs da função." }, 502, stage);
    }
    let parsed: any;
    try { parsed = JSON.parse(text); } catch {
      log("openai_invalid_json", { responseId: aiData?.id || null, outputLength: text.length });
      return reply({ sucesso: false, erro: "A IA devolveu uma estrutura inválida. Nenhuma compra foi registrada." }, 502, stage);
    }
    const leitura = normalize(parsed);
    const sum = leitura.produtos.reduce((acc: number, p: any) => acc + p.valor_total, 0);
    const diff = Math.round((sum - leitura.valor_total) * 100) / 100;
    log("extraction_complete", {
      responseId: aiData?.id || null,
      productsCount: leitura.produtos.length,
      invoiceTotal: leitura.valor_total,
      itemsTotal: Math.round(sum * 100) / 100,
      difference: diff,
      elapsedMs: Date.now() - started,
      usage: aiData?.usage || null,
    });
    if (!leitura.produtos.length)
      return reply({ sucesso: false, erro: "A IA não identificou itens legíveis neste documento. Tente enviar o PDF original ou uma foto mais nítida." }, 422, "no_products");

    return reply({
      sucesso: true,
      mensagem: "Leitura concluída. Revise os dados antes de registrar a compra.",
      leitura,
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
