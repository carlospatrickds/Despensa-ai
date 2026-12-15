# Despensa-ai 0.9.0 — Prévia do Silvinho AI

## Conteúdo
- Interface conversacional responsiva com a imagem oficial do Silvinho.
- Nova navegação para o assistente.
- Migração SQL não destrutiva para subcategoria e status de classificação.
- Edge Function `silvinho-assistant`, somente leitura, com autenticação JWT, RLS e agregação de compras/itens.

## Instalação obrigatória antes de testar o assistente
1. Faça backup do projeto Supabase.
2. Revise e execute `supabase/migration_silvinho_v0_9_0.sql` no SQL Editor.
3. Faça deploy de `supabase/functions/silvinho-assistant` com JWT verification habilitado.
4. Confirme que `OPENAI_API_KEY` já está cadastrada nos Secrets do Supabase. Não cole a chave no aplicativo.
5. Abra o app por HTTPS/servidor local, conecte-se e entre na residência.
6. Acesse Silvinho AI e teste perguntas sobre compras.

## Limitações conhecidas desta prévia
- A classificação automática na leitura da nota ainda não foi conectada ao `hyper-processor`. Esta entrega prepara os campos de catálogo e taxonomia, mas não muda o fluxo de leitura existente.
- A interface atual de cadastro manual ainda não oferece seletor de subcategoria.
- Consultas do Silvinho usam até 500 notas mais recentes; a função informa a cobertura retornada.
- Não consulta consumo/movimentações nesta primeira prévia; foco em compras e itens de notas.
- O texto da resposta é gerado pela IA a partir de agregados calculados no servidor.
- Nenhum dado é gravado pelo Silvinho.

## Não realizado
Nenhuma migração foi executada no Supabase e nenhum deploy foi feito no GitHub ou Supabase.
