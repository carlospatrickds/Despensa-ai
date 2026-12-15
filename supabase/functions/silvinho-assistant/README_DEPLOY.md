# Edge Function silvinho-assistant

Função somente leitura para consultas históricas. Autentica o JWT do usuário, consulta `household_members` e `purchases` via Supabase com o token do próprio usuário (RLS ativo), agrega valores no servidor e usa `OPENAI_API_KEY` apenas para redigir a resposta. Não executa INSERT, UPDATE ou DELETE.

Deploy: `supabase functions deploy silvinho-assistant`

Secrets necessárias: `OPENAI_API_KEY`. `SUPABASE_URL` e chave pública são fornecidas pelo ambiente Supabase. A função precisa de verificação JWT habilitada.

Limite atual: até 500 notas mais recentes. As respostas não devem ser consideradas completas quando o período consultado ultrapassar a cobertura retornada.
