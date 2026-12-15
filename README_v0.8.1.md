# Despensa-ai v0.8.1 — Associação inteligente de produtos repetidos

## Ajustes
- A associação ao catálogo compara palavras relevantes do nome do produto, ignorando códigos fiscais e complementos de descrição.
- Quando a descrição de um item se repete na mesma nota, o sistema reaproveita a associação de um item anterior já confirmado.
- Em caso de candidatos ambíguos, mantém a seleção manual para evitar associação incorreta.
- A revisão e o cadastro continuam exigindo confirmação humana; não há gravação automática de estoque.

## Versões
- Aplicativo: 0.8.1
- Edge Function `hyper-processor`: 0.7.6 (não alterada)

## Validação
Verificar sintaxe de `app.js` com `node --check` e integridade do ZIP. A associação deve ser testada no navegador com o catálogo real da residência.
