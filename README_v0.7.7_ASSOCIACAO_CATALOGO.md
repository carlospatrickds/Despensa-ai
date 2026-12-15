# Despensa-ai v0.7.7 — associação segura ao catálogo

## Correção
- Removida a pontuação de correspondência que podia associar qualquer produto do catálogo à descrição fiscal.
- A associação automática agora só ocorre quando o nome completo do produto do catálogo aparece na descrição da nota, ou quando há igualdade exata.
- Se não houver correspondência inequívoca, o item fica sem produto selecionado e recebe o status **Produto não identificado**.
- A confiança da leitura fiscal permanece separada da associação ao catálogo.
- A confirmação continua bloqueada enquanto o usuário não selecionar um produto.

## Importante
Esta versão altera apenas o aplicativo. Não altera nem publica nada no GitHub e não exige novo deploy da Edge Function. A leitura de itens e a soma dos valores continuam dependendo da resposta da função de IA.
