# Despensa-ai v0.8.2 — correção de unidades de embalagem

## Problema corrigido
Produtos criados durante a revisão fiscal podiam receber a unidade-base padrão `un`, mesmo quando a nota informava peso (`g`) ou volume (`ml`). Ao finalizar a compra, a validação bloqueava o lançamento por incompatibilidade.

## Alterações
- O campo Unidade base do cadastro de produto novo passa a vir pré-selecionado com a unidade extraída da nota.
- O cadastro grava o conteúdo da embalagem e a unidade correspondentes ao item fiscal.
- Produtos legados com unidade-base `un` podem ser corrigidos automaticamente para `g` ou `ml` durante a conferência final, somente se ainda não possuírem movimentações de estoque.
- Produtos com histórico de movimentações não são alterados automaticamente; a validação informa a unidade cadastrada e exige correção explícita.

## Versões
- Aplicativo: 0.8.2
- Endpoint `hyper-processor`: 0.7.6 (sem alteração)

## Observação
Esta correção foi verificada estaticamente. A validação final depende de teste no navegador e no Supabase com os produtos da residência.
