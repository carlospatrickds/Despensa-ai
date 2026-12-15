# Despensa-ai v0.7.6 — correção do fluxo de revisão OCR/IA

## Correções
- Corrigida a atribuição de `aiDate`: o código chamava `.value(...)` como função, causando `$(...).value is not a function`. Agora atribui o valor à propriedade `.value`.
- Corrigida a referência ao container de revisão: `#aiItems` foi substituído por `#aiItemCard`, com verificação de existência.
- Atualizado o identificador de cache do service worker para evitar reaproveitamento dos arquivos anteriores.

## Teste
1. Extraia o ZIP em uma pasta nova.
2. Sirva a pasta por HTTP local (não abra o HTML por `file://`).
3. Faça login e envie o cupom PDF.
4. A leitura deve avançar para a normalização e exibir o resumo/itens.

Esta versão corrige dois erros de frontend. Ela não altera nem implanta a Edge Function no Supabase.
