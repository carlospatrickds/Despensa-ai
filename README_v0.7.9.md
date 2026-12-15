# Despensa-ai v0.7.9 — fluxo direto para produto novo

## Correção principal
Quando a IA não encontra correspondência segura no catálogo, o formulário de criação de produto aparece aberto por padrão. A descrição fiscal é sugerida como nome inicial, sem inventar marca ou características.

O botão **Cadastrar produto e confirmar item** cadastra o produto na residência e confirma o item da revisão em uma única ação. Se o nome já existir, associa ao registro existente em vez de bloquear o fluxo. A compra/estoque só é efetivada ao concluir a revisão e registrar a compra.

A seleção de produto existente continua disponível quando houver correspondência. O endpoint permanece identificado como `hyper-processor v0.7.6`; nenhuma Edge Function foi alterada.

## Arquivos alterados
- `app.js`: formulário de novo produto aberto para itens sem associação; cadastro/associação e confirmação em uma única ação; tratamento de duplicidade pelo nome.
- `index.html`: versão exibida atualizada para aplicativo 0.7.9 e endpoint 0.7.6.
- `sw.js`: chave de cache atualizada.

## Limitação
A associação semântica automática continua conservadora: não associa hambúrguer a arroz ou feijão. Para item desconhecido, propõe criar produto com a descrição original, cabendo ao usuário revisar nome, categoria e unidade.
