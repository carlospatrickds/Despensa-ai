# Despensa-ai v0.8.4 — correções da revisão e unidades

## Alterações
- Corrigida a regressão da validação de unidades introduzida na v0.8.3.
- Unidade de comercialização (`un`) não é confundida com unidade de conteúdo (`ml`, `g`, `L`, `kg`). Um frasco de 500 ml vendido como 1 unidade continua representando 1 unidade no saldo quando a unidade-base do catálogo é `un`.
- Removida a alteração automática da unidade-base do catálogo a partir de uma única nota fiscal.
- Conversões entre kg/g e L/ml permanecem quando a unidade-base do produto é de massa ou volume.
- Divergências de unidade não bloqueiam automaticamente a continuidade: o usuário recebe um aviso e decide se prossegue. A unidade-base do catálogo é preservada.
- Ao concluir a revisão de todos os itens, aparece uma confirmação-resumo com total revisado, confirmados, cancelados e comparação dos valores antes de avançar.
- Notificações passam a permanecer por 7 segundos (ou mais quando explicitamente configurado), em vez de desaparecerem em 2,6 segundos.
- Atualizados rodapé e cache para aplicativo v0.8.4. Endpoint permanece hyper-processor v0.7.6.

## Preservação do catálogo
Esta versão não exige migração nova no Supabase. Mantém a migração de catálogo da v0.8.3 já existente no pacote. Não altera dados existentes nem muda automaticamente a unidade-base de produtos cadastrados.

## Validação
- `node --check app.js`
- Integridade do arquivo ZIP (`unzip -t`)

A validação funcional com o Supabase e uma nota real deve ser feita no ambiente do usuário.
