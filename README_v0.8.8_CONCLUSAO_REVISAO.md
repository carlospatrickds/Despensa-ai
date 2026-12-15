# Despensa-ai v0.8.8 — conclusão visual da revisão

## Correção
- Ao confirmar o último item ativo, a tela deixa de reapresentar o último cartão com o botão “Confirmado”.
- O fluxo passa a exibir, no centro da área de revisão, um painel de conclusão informando que todos os itens foram conferidos.
- O painel apresenta quantidades confirmadas e canceladas e oferece o botão “Continuar para finalizar a compra”.
- O botão conduz à etapa de preparação da compra e mantém a confirmação final com resumo de valores.
- O botão inferior também muda para “Continuar para finalizar a compra” quando a revisão termina.
- Se todos os itens forem cancelados, o sistema informa que não há itens para lançar.

## Versões
- Aplicativo: 0.8.8
- Edge Function hyper-processor: permanece 0.7.6
- Banco de dados: sem alterações ou migrações novas.

## Testes executados
- `node --check app.js`: aprovado.
- Integridade do ZIP: verificada após empacotamento.
- Teste funcional no navegador e Supabase: pendente.
