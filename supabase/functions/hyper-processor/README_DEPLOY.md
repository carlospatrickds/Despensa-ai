# Despensa-ai — hyper-processor (correção com diagnóstico)

## Implantação
1. No Supabase, abra Edge Functions → hyper-processor → Code.
2. Substitua o conteúdo de `index.ts` pelo arquivo deste pacote.
3. Faça Deploy da função.
4. Mantenha a secret `OPENAI_API_KEY` existente. Não cadastre service role no frontend.

O runtime Supabase fornece `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEYS`/chaves legadas. O código tenta obter a chave pública das variáveis padrão, sem exigir secret manual adicional.

## Contrato
POST JSON: `{ "arquivo_base64": "...", "tipo_mime": "application/pdf|image/jpeg|image/png|image/webp", "nome_arquivo": "..." }`.

Resposta de sucesso mantém `sucesso`, `mensagem`, `leitura`, `uso`, `salvo_no_estoque:false`, `requer_confirmacao:true`.

## Diagnóstico
Function Logs passam a registrar eventos `openai_request_started`, `openai_http_error`, `openai_empty_output`, `extraction_complete` e `processing_error`. Nunca registram Base64, conteúdo da nota, JWT ou secrets. A resposta inclui `X-Despensa-Stage`; em sucesso também inclui `X-Despensa-Products` e `X-Despensa-OpenAI-Request`.

## Segurança e comportamento
- Verifica JWT do usuário no endpoint Auth.
- Não grava no banco e não altera estoque.
- PDF e imagens JPEG/PNG/WEBP.
- Limite de arquivo: 15 MiB.
- Timeout da chamada OpenAI: 75 segundos.
