// Despensa — aceitar-convite: cria o login de quem recebeu um convite e o liga à residência.
// É chamada sem login (verify_jwt = false). O que autoriza é o convite: aleatório, de uso único e com validade.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, "Content-Type": "application/json" },
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ erro: "Use POST." }, 405);
  try {
    const body = await req.json().catch(() => null);
    const code = String(body?.convite ?? "").slice(0, 40);
    const email = String(body?.email ?? "").trim().toLowerCase();
    const password = String(body?.senha ?? "");
    if (!code || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return reply({ erro: "Confira o código e o e-mail." }, 400);
    if (password.length < 8 || password.length > 72) return reply({ erro: "A senha precisa ter de 8 a 72 caracteres." }, 400);

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
    // O convite é conferido antes de tudo: sem ele, não se descobre nem se um e-mail tem conta.
    const { data: valid, error: checkError } = await admin.rpc("check_household_invite", { p_code: code });
    if (checkError) throw checkError;
    if (!valid) return reply({ erro: "Convite inválido, vencido ou já usado. Peça um novo." }, 403);

    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (error || !data?.user) {
      if (error?.code === "email_exists") return reply({ erro: "Este e-mail já tem conta. Entre com ele e depois use o convite.", ja_tem_conta: true }, 409);
      if (error?.code === "weak_password") return reply({ erro: "Senha fraca. Escolha uma mais difícil." }, 400);
      throw error ?? new Error("Usuário não criado.");
    }
    const { data: household, error: redeemError } = await admin.rpc("redeem_household_invite", { p_code: code, p_user_id: data.user.id });
    if (redeemError) {
      // Outra pessoa usou o convite no mesmo instante: não deixa uma conta solta.
      await admin.auth.admin.deleteUser(data.user.id);
      return reply({ erro: redeemError.message }, 409);
    }
    return reply({ residencia: household });
  } catch (err) {
    console.error("aceitar-convite", err instanceof Error ? err.message : err);
    return reply({ erro: "Não foi possível criar a conta agora. Tente novamente." }, 500);
  }
});
