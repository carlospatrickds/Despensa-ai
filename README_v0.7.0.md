# Despensa-ai v0.7.0 — Revisão guiada item a item

## Fluxo de revisão
- Após a extração, o usuário confirma estabelecimento, data e total da nota.
- Os produtos são apresentados individualmente em cartões, com navegação sequencial.
- Cada item permite associação ao catálogo e edição de quantidade, conteúdo, unidade, preço e total.
- O usuário confirma ou cancela cada item. Itens editados recebem identificação visual e mantêm a descrição original da nota.
- O lançamento só pode ser preparado depois que todos os itens ativos forem confirmados ou cancelados.
- A soma dos itens ativos é comparada ao total da nota. Divergências são exibidas antes de preparar a compra.
- A revisão não grava dados. A compra continua sendo lançada pelo fluxo transacional existente, mediante ação posterior do usuário.

## Observação
A interface foi organizada para uso em telas pequenas, com um item por cartão e campos em coluna no celular. A extração real continua dependendo do contrato e do comportamento da Edge Function `hyper-processor` já configurada no projeto Supabase.
