# Despensa-ai v0.8.9 — Menu móvel no topo

## Alteração
- No celular, o menu de navegação deixa de ficar fixo no rodapé.
- Um botão de menu sanduíche permanece visível na barra superior.
- Ao tocar, abre um painel recolhível logo abaixo do cabeçalho, com os sete destinos de navegação.
- Ao selecionar uma seção, o menu fecha automaticamente.
- Também fecha ao tocar fora dele ou pressionar Esc.
- Em telas maiores, a navegação lateral existente permanece inalterada.

## Arquivos
Substitua os arquivos do aplicativo pelos arquivos deste pacote, preservando os arquivos de configuração do Supabase e os dados locais do navegador. Não há migração de banco de dados nem alteração no endpoint de IA.

## Validação técnica
JavaScript verificado por `node --check`; estrutura do ZIP verificada. Teste visual em aparelho físico ainda necessário.
