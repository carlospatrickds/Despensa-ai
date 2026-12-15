# Despensa-ai v0.8.0 — avanço da revisão item a item

## Correção
A revisão criava cópias dos objetos de cada item ao montar a lista ativa. Assim, quando o usuário confirmava ou cancelava um item, a alteração era aplicada somente à cópia temporária e não ao estado `aiReviewState`. Ao redesenhar a tela, o sistema encontrava o mesmo item ainda pendente e não avançava.

A lista ativa agora mantém referências aos objetos originais de `aiReviewState`. Com isso:
- confirmar um item grava `confirmed=true` no estado real;
- cadastrar produto e confirmar item também grava a confirmação no estado real;
- cancelar item grava `canceled=true` no estado real;
- após confirmar ou cancelar, a revisão seleciona o próximo item pendente;
- o contador e a barra de progresso refletem os itens confirmados/cancelados conforme a lógica existente.

## Versões
- Aplicativo: 0.8.0
- Edge Function `hyper-processor`: 0.7.6 (não alterada)

## Cache
A chave do service worker foi atualizada para `despensa-shell-v080`.

## Validação
JavaScript verificado sintaticamente com `node --check` e integridade do ZIP verificada. O fluxo ainda precisa de teste funcional no navegador e Supabase.
