# Despensa-ai v0.8.5 — Panorama mensal e Kanban de compras

## O que mudou
- O Resumo Doméstico ganhou seletor de competência (mês/ano). O total e as despesas por segmento passam a respeitar o mês selecionado, usando a data da compra (`p.date` / `purchased_at`).
- O cabeçalho informa a quantidade de notas e o total do mês anterior para facilitar a comparação.
- Nova seção **Painel de compras**, com seletor de competência, total gasto, quantidade de notas, estabelecimentos e cartões organizados em colunas semanais (semanas 1 a 5 do mês).
- Os cartões exibem estabelecimento, data, valor e quantidade de itens.
- Não foi alterado o fluxo de gravação, o banco de dados, a Edge Function ou as migrações.
- Versão do aplicativo: 0.8.5. Endpoint da IA permanece 0.7.6.

## Critério temporal
A competência é determinada pela data da compra registrada na nota, não pela data em que o usuário fez a importação ou confirmou a revisão. Compras com data de outro mês aparecem na competência correspondente.

## Limitação desta versão
O Kanban organiza compras já registradas por semana. Notas em rascunho ou em revisão não são persistidas como cartões, pois o fluxo atual só mantém a leitura em memória até a confirmação final. Para colunas de workflow como “A conferir”, “Revisadas” e “Registradas”, será necessário implementar persistência de rascunhos no banco.

## Validação realizada
- `node --check app.js` sem erros de sintaxe.
- Pacote ZIP validado com `unzip -t`.
- Não foi realizado teste funcional em navegador nem teste de integração com Supabase nesta etapa.
