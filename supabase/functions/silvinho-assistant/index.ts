// Silvinho AI 0.9.2 — consultas históricas e frequência correta de produtos.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-api-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...cors, "Content-Type": "application/json" },
});

function localYearMonth(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Recife", year: "numeric", month: "2-digit",
  }).formatToParts(date);
  const year = parts.find(p => p.type === "year")!.value;
  const month = parts.find(p => p.type === "month")!.value;
  return `${year}-${month}`;
}
function shiftMonth(ym: string, delta: number) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
function selectPeriod(question: string, allRows: any[]) {
  const q = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const current = localYearMonth();
  let label = "histórico disponível";
  let from: string | null = null;
  let to: string | null = null;
  let rows = allRows;

  if (/\b(neste mes|esse mes|este mes|mes atual|mes corrente)\b/.test(q)) {
    from = to = current; label = `mês atual (${current})`;
  } else if (/\b(ultimos dois meses|ultimos 2 meses|dois ultimos meses|2 ultimos meses)\b/.test(q)) {
    from = shiftMonth(current, -1); to = current; label = `últimos dois meses (${from} a ${to})`;
  } else if (/\b(ultimo mes|mes passado|mes anterior)\b/.test(q)) {
    from = to = shiftMonth(current, -1); label = `mês anterior (${from})`;
  } else {
    const yearMatch = q.match(/\b(20\d{2})\b/);
    if (/\b(neste ano|este ano|ano atual|ano corrente)\b/.test(q)) {
      from = `${current.slice(0, 4)}-01`; to = `${current.slice(0, 4)}-12`; label = `ano atual (${current.slice(0, 4)})`;
    } else if (yearMatch) {
      from = `${yearMatch[1]}-01`; to = `${yearMatch[1]}-12`; label = `ano ${yearMatch[1]}`;
    }
  }

  if (from && to) rows = allRows.filter(p => {
    const month = String(p.purchased_at || "").slice(0, 7);
    return month >= from! && month <= to!;
  });
  return { rows, label, from, to, currentMonth: current };
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Método não permitido." }, 405);
  try {
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!token) return reply({ error: "Autenticação obrigatória." }, 401);
    const url = Deno.env.get("SUPABASE_URL") || "";
    const key = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || "";
    const openai = Deno.env.get("OPENAI_API_KEY") || "";
    if (!url || !key || !openai) return reply({ error: "Configuração incompleta da função." }, 500);

    const sb = createClient(url, key, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false },
    });
    const { data: { user }, error: authErr } = await sb.auth.getUser(token);
    if (authErr || !user) return reply({ error: "Sessão inválida ou expirada." }, 401);

    const body = await req.json();
    const question = String(body.question || "").trim();
    if (!question || question.length > 1200) return reply({ error: "Envie uma pergunta de até 1.200 caracteres." }, 400);

    const { data: members, error: memberErr } = await sb.from("household_members")
      .select("household_id").eq("user_id", user.id);
    if (memberErr) return reply({ error: "Não foi possível identificar sua residência." }, 403);
    const householdIds = (members || []).map(x => x.household_id);
    if (!householdIds.length) return reply({ error: "Nenhuma residência vinculada ao usuário." }, 403);

    const { data: purchases, error: pErr } = await sb.from("purchases")
      .select("id,market_name,purchased_at,invoice_total,purchase_items(id,description_original,normalized_quantity,base_unit,unit_price,line_total,products(name,category,subcategory))")
      .in("household_id", householdIds).order("purchased_at", { ascending: false }).limit(500);
    if (pErr) {
      console.error("purchase query error", pErr.message, pErr.code);
      return reply({ error: "Falha ao consultar histórico de compras.", detail: pErr.message, code: pErr.code }, 500);
    }

    const allRows = purchases || [];
    const selected = selectPeriod(question, allRows);
    const rows = selected.rows;
    const summary: any = {
      period_requested: selected.label,
      period_from: selected.from,
      period_to: selected.to,
      records_in_period: rows.length,
      purchase_count: rows.length,
      total: rows.reduce((s, p) => s + Number(p.invoice_total || 0), 0),
      by_month: {}, by_market: {}, by_category: {}, products: {},
      available_history: {
        from: allRows.length ? String(allRows[allRows.length - 1].purchased_at || "").slice(0, 10) : null,
        to: allRows.length ? String(allRows[0].purchased_at || "").slice(0, 10) : null,
        fetched_records: allRows.length,
        limit: 500,
      },
    };

    for (const p of rows) {
      const month = String(p.purchased_at || "").slice(0, 7);
      summary.by_month[month] = (summary.by_month[month] || 0) + Number(p.invoice_total || 0);
      const market = p.market_name || "Estabelecimento não identificado";
      summary.by_market[market] = (summary.by_market[market] || 0) + Number(p.invoice_total || 0);
      for (const it of p.purchase_items || []) {
        const prod = Array.isArray(it.products) ? it.products[0] : (it.products || {});
        const cat = prod.category || "Não classificado";
        const sub = prod.subcategory || "Sem subcategoria";
        const label = `${cat} / ${sub}`;
        summary.by_category[label] = (summary.by_category[label] || 0) + Number(it.line_total || 0);
        const name = String(prod.name || it.description_original || "Produto não identificado").trim();
        const unit = String(it.base_unit || "un").trim();
        // Agrupa por produto e unidade para não somar, por exemplo, kg com unidades.
        const productKey = `${name}|||${unit}`;
        if (!summary.products[productKey]) {
          summary.products[productKey] = {
            name,
            quantity: 0,
            unit,
            spent: 0,
            purchase_count: 0,
            item_occurrences: 0,
            _purchase_ids: new Set<string>(),
          };
        }
        const product = summary.products[productKey];
        product.quantity += Number(it.normalized_quantity || 0);
        product.spent += Number(it.line_total || 0);
        product.item_occurrences += 1;
        product._purchase_ids.add(String(p.id));
      }
    }

    // Frequência = número de notas distintas em que o produto apareceu.
    // Ocorrências = linhas de itens; quantidade = soma da quantidade normalizada.
    for (const product of Object.values(summary.products) as any[]) {
      product.purchase_count = product._purchase_ids.size;
      delete product._purchase_ids;
    }
    const productsRanked = Object.values(summary.products as Record<string, any>)
      .sort((a: any, b: any) => b.purchase_count - a.purchase_count || b.quantity - a.quantity)
      .slice(0, 30);
    summary.products = productsRanked;

    const prompt = `Você é Silvinho AI, assistente de histórico doméstico. Responda em português brasileiro, de forma objetiva. Use exclusivamente os dados JSON fornecidos. Não invente valores, datas, categorias nem registros. IMPORTANTE: o objeto já está filtrado para o período solicitado; use exatamente o campo total e não some períodos fora dele. Se records_in_period for zero, diga que não há compras registradas no período. Se o período solicitado exceder available_history, informe a limitação. Valores em reais. Para ranking de produtos, use purchase_count como número de NOTAS DISTINTAS em que o produto apareceu; NUNCA confunda com item_occurrences (linhas de itens) ou quantity (quantidade adquirida). Ao responder "mais comprados", informe o critério utilizado. Produtos com unidades diferentes aparecem separadamente. Não afirme que consultou estoque. Pergunta: ${question}\nDados do período: ${JSON.stringify(summary)}`;
    const ai = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: `Bearer ${openai}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "gpt-4o-mini", input: prompt, max_output_tokens: 700 }),
    });
    const result = await ai.json();
    if (!ai.ok) return reply({ error: "O serviço de IA não conseguiu responder." }, 502);
    const answer = typeof result.output_text === "string" ? result.output_text :
      (result.output || []).flatMap(x => x.content || []).filter(x => x.type === "output_text").map(x => x.text).join("\n");
    return reply({
      answer: answer || "Não encontrei dados suficientes para responder.",
      sources: ["compras", "itens das notas", "catálogo de produtos"],
      coverage: summary.available_history,
      period: selected.label,
      total: summary.total,
      purchase_count: rows.length,
      records: allRows.length,
    });
  } catch (e) {
    console.error("silvinho-assistant error", e?.message || e);
    return reply({ error: "Erro interno ao consultar o histórico." }, 500);
  }
});
