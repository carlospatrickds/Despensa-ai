# Despensa-ai v0.5.0 — integração inicial de dados com Supabase

## Alterações
- O catálogo de produtos passa a inserir em `public.products`, sempre vinculado à residência ativa.
- Ao autenticar, o app identifica a primeira residência retornada pelo Supabase e carrega produtos, compras/itens e movimentações dessa residência.
- Saídas, perdas e ajustes passam a inserir em `public.stock_movements`.
- O lançamento de compras grava `purchases`, `purchase_items` e `stock_movements`. Se a gravação dos itens ou movimentos falhar, tenta remover a compra principal para evitar registro parcial.
- O rodapé passa a identificar a versão 0.5.0.

## Importante
- O aplicativo não migra automaticamente dados antigos que existam apenas no `localStorage`. Isso evita duplicação ou envio involuntário de dados.
- A residência ativa é, por enquanto, a primeira residência retornada pela consulta do usuário. Se houver múltiplas residências, será necessário adicionar seletor.
- A operação de compra usa várias chamadas REST, não uma transação SQL única. O código tenta compensar falhas apagando a compra principal; validar no ambiente Supabase antes de uso real.
- A função de leitura fiscal e a ROSE ainda não estão integradas nesta versão.
- A integração depende do esquema `supabase/schema.sql` já aplicado no projeto e das políticas RLS correspondentes.

## Teste recomendado
1. Abrir a pasta em servidor local (por exemplo, Live Server), não via `file://`.
2. Entrar com usuário já criado.
3. Conferir em Configurações que a URL e publishable key do projeto estão configuradas.
4. Confirmar a mensagem “Dados sincronizados com o Supabase” na área de residência/configuração.
5. Cadastrar um produto de teste e verificar sua presença em Table Editor > products, com `household_id` da residência.
6. Só depois testar compra e movimentação.

## Atualização v0.5.1 — registro atômico de compras

Antes de usar o ZIP v0.5.1, execute `supabase/migration_compra_atomica_v0_5_1.sql` no SQL Editor do Supabase.
A função RPC registra compra, itens e movimentações na mesma transação. Se qualquer etapa falhar, o PostgreSQL reverte toda a operação. O aplicativo só confirma a compra após a RPC concluir e recarrega os dados da nuvem.
