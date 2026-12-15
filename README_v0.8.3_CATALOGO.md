# Despensa-ai v0.8.3 — gestão segura do catálogo

## Melhorias
- Identificação de possíveis duplicidades no catálogo por semelhança textual, com indicação visual; a sugestão não altera dados automaticamente.
- Associação da leitura fiscal com correspondência parcial de palavras e abreviações (por exemplo, `CHUL` pode sugerir `CHULETAO`). Empates permanecem para confirmação humana.
- Repetições confirmadas na mesma nota reaproveitam a associação já revisada.
- Unificação de dois cadastros ativos com a mesma unidade-base. As referências de `purchase_items` e `stock_movements` passam para o produto mantido; valores, datas e registros históricos não são apagados.
- O cadastro de origem fica arquivado e vinculado ao produto de destino (`merged_into_id`).
- Arquivamento de produto sem saldo, preservando o histórico. Produto com saldo diferente de zero deve ser unificado antes, para não ocultar estoque.
- Reativação de produto arquivado manualmente. Cadastros que foram unificados não podem ser reativados pelo botão comum.
- Produtos arquivados deixam de aparecer nos seletores de novas compras, consumo e revisão fiscal.

## Migração obrigatória no Supabase
Antes de usar unificação/arquivamento, execute no SQL Editor:

`supabase/migration_catalogo_v0_8_3.sql`

A migração adiciona `archived_at` e `merged_into_id` e cria a RPC `merge_catalog_products`. O aplicativo não executa a migração automaticamente.

## Regras de segurança
- A unificação só ocorre dentro da mesma residência e para usuário membro autenticado.
- A unidade-base precisa ser idêntica. Não são feitas conversões automáticas entre kg/g ou L/ml durante a unificação.
- A confirmação é explícita e a origem permanece arquivada como trilha de auditoria.
- Não há exclusão definitiva de produtos com histórico.
- A detecção de duplicidade é apenas uma sugestão; nunca unifica sem confirmação.

## Versões
- Aplicativo: 0.8.3
- Edge Function `hyper-processor`: 0.7.6 (não alterada)

## Escopo da entrega
Pacote do aplicativo e migração SQL. Nenhuma alteração foi publicada no GitHub ou aplicada no Supabase nesta entrega.
