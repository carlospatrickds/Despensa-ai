# Despensa-ai 0.7.1 — tratamento de requisições OCR/IA

## Alterações
- Impede iniciar uma segunda análise enquanto houver uma requisição em andamento.
- Exibe o estado de preparação e espera pela IA, com contador de tempo.
- Interrompe a requisição após 90 segundos usando AbortController.
- Apresenta mensagem específica para timeout, cancelamento, HTTP e resposta sem itens estruturados.
- Lê a resposta HTTP como texto antes de interpretar JSON, preservando mensagens de erro não JSON.
- Mantém a revisão humana e não grava compra automaticamente durante a extração.

## Limitação importante
Esta versão melhora o comportamento do navegador quando a Edge Function demora ou não responde. Ela não corrige, por si só, erros internos da Edge Function `hyper-processor`, nem comprova que o código publicado nela aceita PDFs. Para identificar falha interna, consultar Supabase → Edge Functions → hyper-processor → Logs no horário da tentativa.

## Testes
- `node --check app.js`: aprovado.
- Integridade do ZIP: verificada após empacotamento.
- Teste real contra a Edge Function/OpenAI: pendente.
