# Despensa-ai v0.7.4 — correção da preparação de arquivos

Este pacote contém o aplicativo web completo e o código-fonte da Edge Function `hyper-processor`.

## Conteúdo
- `index.html`, `app.js`, `styles.css`: aplicativo web (base funcional v0.7.4, com leitura por ArrayBuffer, conversão Base64 em blocos, timeout local de 20 segundos e revisão item a item).
- `supabase/functions/hyper-processor/index.ts`: código da Edge Function v0.7.3 para manter junto ao projeto.
- `supabase/schema.sql` e `supabase/migration_compra_atomica_v0_5_1.sql`: referências SQL existentes. Não execute novamente sem necessidade.

## Testar o aplicativo
1. Extraia toda a pasta `despensa_integracao`.
2. Sirva a pasta por um servidor HTTP local (não abra `index.html` diretamente via `file://`).
3. Entre com a conta já cadastrada.
4. Confirme que a URL do projeto e a chave pública já configuradas nas preferências do aplicativo continuam preenchidas.
5. Acesse Entrada de Dados e envie o `cupom.pdf`. A preparação local deve avançar para envio; se falhar, exibirá erro específico em até 20 segundos. O cache do service worker foi versionado para evitar servir o JavaScript antigo.
6. A leitura deve retornar o estabelecimento, data, total e produtos; depois apresentar a revisão individual.

## Importante sobre o backend
O frontend chama `https://<PROJECT_REF>.supabase.co/functions/v1/hyper-processor` e espera o contrato JSON descrito no código. O arquivo `supabase/functions/hyper-processor/index.ts` é o código-fonte da função implantada separadamente no Supabase. Incluir esse arquivo no ZIP não faz deploy automático.

A função usa a secret `OPENAI_API_KEY` já cadastrada no Supabase e as variáveis padrão do ambiente Supabase. Não coloque a chave OpenAI no frontend nem neste pacote.

## Segurança e gravação
A função apenas extrai os dados e retorna `salvo_no_estoque: false` e `requer_confirmacao: true`. A compra só deve ser registrada após revisão e confirmação no aplicativo, usando a RPC transacional existente.

## Limite da validação
O pacote foi reunido a partir da versão web v0.7.2 e do código de Edge Function v0.7.3. A integração real ainda precisa ser validada com o cupom no ambiente Supabase; não declarar leitura aprovada até conferir os 11 itens e o total de R$ 106,89.
