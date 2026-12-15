# Despensa-ai v0.7.8

## Alterações
- Corrigido o fluxo de cancelamento de item da revisão fiscal, com remoção imediata do item da lista ativa e feedback visual.
- Adicionado cadastro contextual de produto novo diretamente na revisão, com gravação no catálogo Supabase da residência e associação ao item; não gera movimentação de estoque.
- Reforçada a confirmação explícita do item antes de finalizar a compra.
- Adicionadas microinterações nos botões (hover, pressionamento, foco acessível) e animação discreta na troca de cartão. Respeita `prefers-reduced-motion`.
- Identificação visual separa Aplicativo v0.7.8 e endpoint `hyper-processor` v0.7.6.
- Cache do service worker atualizado para `despensa-shell-v078`.

## Importante
- Não altera nem implanta a Edge Function. O endpoint permanece na versão informada pelo usuário (0.7.6).
- Não faz deploy no Supabase.
- O cadastro de novo produto requer sessão autenticada e residência ativa.
