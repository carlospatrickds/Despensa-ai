# Despensa-ai v0.6.1 — Correção do contrato OCR/IA

## Correção
A Edge Function `hyper-processor` retorna o envelope `{ sucesso, mensagem, leitura, uso, salvo_no_estoque, requer_confirmacao }`. Os dados fiscais ficam dentro de `leitura`, e as linhas ficam em `leitura.produtos`. A versão 0.6.0 procurava os itens no nível externo e não reconhecia os nomes do esquema fiscal.

A versão 0.6.1 passa a:
- Desempacotar `leitura` antes de normalizar a resposta.
- Ler `produtos[]` e os campos `descricao_original`, `nome_normalizado`, `marca`, `quantidade`, `unidade`, `preco_unitario`, `desconto` e `valor_total`.
- Ler `estabelecimento`, `data_compra` e `valor_total` da nota.
- Converter unidades fiscais usuais (KG, G, LT, ML, UN, UND) para as unidades aceitas pelo aplicativo.
- Converter datas `DD/MM/AAAA` para `AAAA-MM-DD` e valores decimais brasileiros para números.
- Preservar revisão humana e confirmação explícita antes de gravar compra/estoque.

## Segurança e persistência
A função `hyper-processor` continua recebendo o arquivo com o JWT do usuário. A chave OpenAI permanece nos Secrets do Supabase. A leitura não grava compra; o lançamento segue pela RPC transacional `register_purchase_with_stock`.

## Teste necessário
A normalização foi conferida com uma resposta simulada no formato real da Edge Function. O teste real com uma nota fiscal e o Supabase precisa ser repetido no navegador.
