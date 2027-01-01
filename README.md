Versão do aplicativo: 1.9.0 | Endpoint hyper-processor: 0.7.6

# Despensa — Controle inteligente de compras e estoque (MVP 0.4)

## O que já está implementado
- PWA responsiva com navegação por módulos.
- Importação de arquivos PDF/imagem e captura por câmera do celular.
- Cadastro de produtos com unidade-base, conteúdo por embalagem e estoque mínimo.
- Registro manual de compras com entrada automática no estoque.
- Registro de consumo, perda e ajuste.
- Saldo calculado pela soma das movimentações (não sobrescreve o histórico).
- Despensa com filtro "Só alimentos" e arquivo JSON dos alimentos com saldo, para carregar na Calculadora de Déficit Calórico.
- Painel, relatórios mensais/trimestrais/anuais e exportação CSV.
- Campos de configuração Supabase e endpoint de IA.
- Esquema SQL inicial com tabelas e RLS.
- Edge Function de exemplo para análise de imagens por IA.

## Limitações conhecidas desta entrega
1. Cadastrar produtos, compras e movimentações exige login e residência no Supabase; o localStorage guarda apenas uma cópia para consulta.
2. O upload de PDF é reconhecido pela interface, mas a extração automática de PDF ainda precisa de pipeline de renderização/OCR.
3. A função de IA é um esqueleto para imagens; precisa ser implantada e testada no projeto Supabase. A resposta da IA ainda não é convertida automaticamente em itens da compra nesta versão.
4. A aplicação não possui autenticação/tela de residência nesta primeira entrega.
5. Conversões são controladas por unidade compatível; o cadastro deve usar unidade-base coerente. Não misture massa e volume sem densidade específica.
6. A soma de compras no dashboard é baseada nos valores totais das notas; o relatório por segmento usa os totais dos itens lançados.

## Como testar localmente
PWA/service worker exige origem HTTP/HTTPS. Na pasta do projeto, com Python instalado:
```bash
python -m http.server 8000
```
Abra `http://localhost:8000`. Para testar no celular, publique em hospedagem HTTPS ou use um túnel seguro na mesma rede.

## Instalação como PWA
Publique os arquivos `index.html`, `styles.css`, `app.js`, `manifest.webmanifest` e `sw.js` em HTTPS. No Android, use o menu do navegador > Instalar aplicativo/Adicionar à tela inicial.

## Configurar Supabase
1. Crie um projeto Supabase.
2. Abra SQL Editor e execute `supabase/schema.sql`.
3. Configure autenticação e o fluxo seguro de criação de residência/membros.
4. Configure URL e chave pública no menu Conexões do app.
5. **A sincronização de dados ainda não está ligada nesta versão**: o schema está preparado, mas é necessário implementar o adaptador de persistência/autenticação antes de usar como base compartilhada.

## Configurar IA
1. Implante a função `supabase/functions/hyper-processor`.
2. Configure `OPENAI_API_KEY` como secret da Edge Function.
3. Informe o endpoint da função em Conexões.
4. Nesta etapa a função analisa imagens. Para PDF, adicionar conversão de páginas em imagens/OCR e controle de tamanho.
5. A análise deve sempre ser revisada pelo usuário antes de virar compra/estoque.

## Próximas etapas recomendadas
- Autenticação Supabase e múltiplos membros da residência.
- Sincronização real de produtos, compras e movimentos.
- Tela de revisão das sugestões da IA e associação com catálogo.
- Extração de PDF multipágina e OCR com fallback.
- Armazenamento seguro de documentos originais.
- Lotes e validade por lote; previsão de duração do estoque.
- Preço médio e comparação por kg/L/unidade.


## Identidade visual
A interface utiliza amarelo, preto, cinza e azul índigo, conforme identidade visual definida para o projeto.


## Teste de conexão Supabase (v0.3)
O botão de teste consulta `GET /auth/v1/health` enviando a chave publishable somente no cabeçalho `apikey`. Não use `GET /rest/v1/` para validar uma chave publishable: a raiz OpenAPI da Data API exige uma chave secret e pode retornar HTTP 401 mesmo quando a chave pública está correta. A validação não comprova sincronização de tabelas; isso depende da implantação do esquema, das políticas RLS e da implementação da camada de dados.


## Versão 0.4 — autenticação e criação da primeira residência
- Cliente Supabase JS v2 carregado como módulo ES.
- Teste de conectividade pelo endpoint Auth `/auth/v1/health`, sem usar a raiz `/rest/v1/`.
- Login por e-mail e senha com sessão persistida pelo SDK.
- Consulta de residências visíveis pela RLS e criação da primeira residência por `public.create_household`.
- O usuário autenticado que executa a RPC é incluído como proprietário pela função SQL.

**Limitação importante:** compras, produtos e movimentações ainda permanecem no armazenamento local do navegador. Esta versão não sincroniza esses módulos com o banco. Não apague os dados locais e não considere o aplicativo pronto para uso definitivo até a implementação e validação dessa camada de sincronização.

Para abrir corretamente, sirva a pasta por HTTP/HTTPS (por exemplo, `python -m http.server 8000`) e acesse `http://localhost:8000`. O carregamento do SDK depende de acesso à internet.


## Versão 0.4.2 — correção de inicialização

O JavaScript principal agora é carregado como script clássico com `defer`, não como módulo ES. Isso evita o bloqueio de módulos locais em navegadores quando `index.html` é aberto diretamente. O carregamento do SDK Supabase continua sendo dinâmico e opcional. O service worker foi desativado nesta versão para impedir que arquivos antigos sejam servidos pelo cache durante a configuração. Para chamadas Supabase, prefira abrir via Live Server/localhost.


## Versão 0.8.5

Painel mensal com seleção de competência e Kanban semanal de compras registradas. Consulte `README_v0.8.5_PAINEL_MENSAL_KANBAN.md`.


## Versão 0.9.4 — correções

- Compra: o formulário é limpo após gravar e uma compra igual pede confirmação.
- Compra: novo campo **Total pago**, que preserva descontos.
- Compra: unidades sem conversão (ex.: produto em kg e item em ml) são recusadas.
- Compra: a observação é salva e cada compra pode ser excluída no Painel de compras (exige a migração abaixo).
- Estoque: o app lê todas as movimentações, sem o corte de 1.000 linhas.
- Estoque: ajuste para acrescentar ou retirar; mínimo 0 não gera aviso de reposição.
- Datas seguem o horário do aparelho.
- A função antiga `analisar-nota` foi removida do projeto; use `hyper-processor`.
- `create_household` foi incluída no `schema.sql`.

**Banco existente:** revise e execute `supabase/migration_correcoes_v0_9_4.sql`.

**Instalação nova:** execute, nesta ordem, `schema.sql` e as migrações v0.5.1, v0.8.3, v0.9.0, dicionário v1.1, v0.9.4, lista de compras v1.5.0 e taxas e descontos v1.7.0.


## Versão 0.9.5 — tela de compra

- Itens em cartões, sem rolagem lateral no celular.
- O formulário de compra fica escondido durante a revisão da IA e volta na última etapa.
- Um único botão grava a compra: **Lançar compra no estoque**.
- A categoria do produto novo é sugerida pelo dicionário; sem correspondência, fica em Outros.
- Toque duplo não cadastra o mesmo produto duas vezes.
- Não exige migração no Supabase.


## Versão 0.9.6 — gastos do mês

**Foco do app:** mostrar quanto se gastou por mês em cada segmento e quanto se comprou de cada item, lendo a nota fiscal em vez de digitar. O estoque é secundário.

- Tela inicial com total do mês, gasto por segmento e por item, com quantidade (ex.: Leites, 15 L · 15 un, R$ 50,00).
- Período por mês, 3 meses, ano ou datas livres, com comparação ao período anterior e resumo mês a mês.
- Peso e volume vêm do tamanho impresso no nome do produto (500ML, 5L, 600GR) quando a compra é por unidade.
- Leitura da nota em lista, com **Aceitar todos**; só itens com pendência pedem revisão individual.
- Painel **Definir segmentos** em Produtos, com sugestão pelo nome.
- Não exige migração no Supabase.


## Versão 1.0.0 — redesign

- A tela inicial é um cupom fiscal com o total, a divisão e os itens do período.
- No celular, barra inferior com **Ler nota** no centro; as outras telas ficam em **Mais**.
- Paleta: índigo `#2b2a8c`, cupom `#fff1b0`, amarelo `#f4c542`, fundo `#eceef5`, texto `#1c1b33`. Tipos: Archivo Black (títulos e valores) e DM Sans (texto).
- Aviso em qualquer tela quando falta entrar na conta.
- `styles.css` foi reescrito em um único bloco organizado. Não exige migração no Supabase.


## Versão 1.0.1 — conexão gravada

- A URL e a chave publicável já vêm no app: em um aparelho novo, basta entrar com e-mail e senha.
- Mantenha o cadastro de novos usuários desativado no Supabase, porque a leitura por IA aceita qualquer usuário autenticado.


## Versão 1.1.0 — Silvinho com estoque e voz

- Botão do Silvinho em quase todas as telas: toque, fale e confirme. Ex.: “tirar 1 sabonete”, “usei 2 detergentes”, “acabou o leite”.
- Nenhuma saída é gravada sem confirmação, e há **Desfazer**. A gravação é feita pelo app; a função `silvinho-assistant` continua somente leitura.
- Responde sobre estoque, meses pelo nome, períodos e quantidades em litros e quilos. Totais são calculados sem IA.
- `hyper-processor` passa a exigir vínculo com uma residência.
- A voz usa o reconhecimento do navegador (Chrome no Android). Sem suporte, use o microfone do teclado.
- Publique as funções `silvinho-assistant` e `hyper-processor`. Não exige migração.


## Versão 1.2.0 — leitura de fotos

- Antes do envio, o app mostra a foto, tenta colocá-la em pé e permite girar.
- Fotos usam `gpt-6-luna` com a imagem no tamanho original; sem acesso a ele, a função usa `gpt-4o-mini`. PDFs continuam em `gpt-4o-mini`. A secret opcional `OPENAI_PHOTO_MODEL` troca o modelo das fotos.
- A função confere soma, número de itens e quantidade × preço. Se não fechar, faz uma segunda leitura e fica com a melhor.
- Leitura que não bate com a nota gera um aviso e pede confirmação antes de aceitar.
- Exige publicar a função `hyper-processor`.


## Versão 1.3.0 — baixa por fração

- Em Consumo: **Todo, 3/4, Metade, 1/3, 1/4** ou outra quantidade, com prévia do que sai e do que fica.
- Com mais de uma embalagem, a fração vale para uma; dá para trocar para o total. Com uma ou menos, vale para o que resta.
- Nas saídas, a lista mostra só o que tem em estoque, com o saldo.
- O Silvinho entende “usei metade do leite”, “um terço do arroz”, “1/4 do queijo”.
- Não exige migração nem publicação de funções.


## Versão 1.4.0 — nomes corretos

- Na conferência, o nome dos itens novos é editável na própria lista. Leituras com dúvida pedem **Confira o nome**.
- Em Produtos, **Editar** muda nome, segmento, tamanho da embalagem e aviso de estoque.
- Memória: o texto do cupom de cada compra fica ligado ao produto. Se o texto se repetir, mesmo com uma ou duas letras diferentes, o produto é reconhecido com o nome corrigido. Números diferentes (1L e 2L) nunca são confundidos.
- Não exige migração nem publicação de funções.


## Versão 1.5.0 — lista de compras

- Tela **Lista**, compartilhada pela residência. O que acaba ou chega ao mínimo entra sozinho; cada item pode ser removido.
- Itens por voz ou texto: “comprar água, macarrão, arroz”. O que não está nos produtos nem no dicionário (ex.: “carro”) fica em destaque, para manter ou remover.
- O Silvinho também entende “comprar arroz e leite”, “tirar leite da lista” e “o que preciso comprar?”.
- Ao lançar uma nota, os produtos comprados saem da lista. Nota com data anterior ao pedido não mexe nele.
- **Exige** `supabase/migration_lista_compras_v1_5_0.sql`. A função `lista-compras` (usa `OPENAI_API_KEY`) separa falas sem vírgulas; sem ela, o app separa sozinho.


## Versão 1.5.1 — voz e modelos

- O Silvinho usa a voz em português mais natural instalada no aparelho. Em **Conta → Voz do Silvinho** dá para ouvir e trocar.
- `gpt-4o-mini` (desligado pela OpenAI em 14/01/2027) trocado por `gpt-6-luna` nas três funções. Ele fica só como reserva na leitura de PDF.


## Versão 1.6.0 — compra ditada

- Em **Ler nota → Falar ou digitar**, a pessoa diz itens, quantidades e valores (e, se quiser, loja, data e total). A IA organiza e tudo passa pela mesma conferência da nota.
- O valor dito vale pelo item inteiro, salvo “cada” ou “o quilo”. As contas são feitas na função, não pela IA. Item sem valor fica pendente.
- Usa a função `lista-compras` 1.1.0 (`modo: "compra"`). Sem migração.
- Escolha de segmento por busca: digitar “do” mostra Doces; palavras como “churros” ou “detergente” levam ao segmento certo. Dicionário ampliado.
- Lista: estimativa pelo último preço pago em cada item, com total. Itens sem compra anterior ficam fora e isso é avisado.


## Versão 1.6.1 — gravação contínua

- Na lista e na compra ditada: começar, **Pausar**, **Continuar** e **Finalizar**. O app religa o reconhecimento entre os silêncios.
- Sem internet, troca de aplicativo ou 2 minutos de silêncio viram pausa, sem perder o texto. O Silvinho continua com uma fala por vez.


## Versão 1.6.2

- `index.html` pede `styles.css`, `app.js` e o dicionário com `?v=versão`: **troque esse número a cada publicação**, senão o celular pode misturar arquivos novos e antigos.
- “Falar ou digitar” não abre mais o teclado sozinho.


## Versão 1.6.3 — tutorial

- Seção **Tutorial** (menu Mais), com o vídeo e atalhos por etapa. O vídeo (2,5 MB) só baixa ao tocar.
- Data futura ou de mais de um ano na nota pede confirmação.

## v1.7.0 — taxas, descontos e pedidos do iFood
- **Exige** `supabase/migration_taxas_descontos_v1_7_0.sql`, aplicada **antes** de publicar o site: sem ela, lançar compras falha. Pode ser repetida e não altera dados existentes.
- Publique também a função `hyper-processor`, que passa a ler até 4 prints do mesmo pedido.
- `purchases.invoice_total` é o valor realmente pago: itens + `fees` − `discount`.

## v1.7.1 — pedidos da Rappi
- `hyper-processor`: preço por unidade, itens excluídos, promoções já embutidas nos itens e produto por peso sem total (calculado pelo que sobra e marcado para conferência). Publique a função junto com o site; o banco não muda.

## v1.8.0 — convites para a residência
- Em **Conta**, quem criou a residência vê quem participa, envia convites e remove pessoas. O convite vale 7 dias e só serve uma vez.
- Quem recebe o link cria a própria conta (e-mail e senha) e já entra na residência; não é preciso usar o painel do Supabase.
- **Exige**, antes de publicar o site: `supabase/migration_convites_v1_8_0.sql` e a função `aceitar-convite`, publicada com `verify_jwt = false` (quem autoriza é o convite).

## v1.8.1 — fígado e outros cortes
- Fígado, miúdos e mais cortes de carne entram em **Proteínas animais** (antes, iam para Outros). Só o dicionário muda; o banco e as funções ficam iguais.

## v1.8.2 — pastas de alho e de cebola
- Pasta de alho e de cebola entram em **Temperos e especiarias**, e não em Higiene pessoal. Outros itens comuns que caíam em Outros ou no grupo errado também ganharam segmento.
