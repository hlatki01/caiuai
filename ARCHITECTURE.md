# Arquitetura

- **Interface:** React, Vite e Tailwind em `src/`, compilada em `dist/`.
- **Servidor:** `server.js`, Node sem framework. Serve a API, as páginas de confirmação e o `dist/`. `provedores.js` envia por SMTP e pela Evolution API (WhatsApp).
- **Dados:** JSON em `data/`. `inscricoes.json` e `comunidade.json` são de produção e ficam fora do git; `municipios_pr.json` é a base de cidades e bairros.
- **Avisos:** a cada `INTERVALO_MS` o servidor relê os locais inscritos. A primeira leitura só guarda a referência.
- **Identidade:** sem conta. Um cookie aleatório identifica o navegador; o servidor guarda apenas o hash dele.
- **Navegador:** locais salvos e avisos do desktop ficam no `localStorage`.

## Fontes, medidas em 26/12/2026
- **Copel:** uma resposta de 489 KB cobre o estado (795 registros, 198 municípios). 614 vieram sem previsão de retorno e nenhum estava marcado como programado. Cache de 60 s.
- **Sanepar:** camada ArcGIS com 145 paradas, 20 por página, com paginação. Hoje é consultada por ponto.
- Ambas parecem remover a ocorrência ao encerrar, então sumir da lista é o único sinal de retorno.

## Limitações conhecidas, previstas para a etapa 4
- Se uma fonte cai, os avisos da outra também esperam (`verificarInscricoes`).
- Mudança de previsão não gera aviso (`assinaturaSituacao`).
- O aviso do desktop dispara já na primeira leitura (`src/lib/notificacoes.ts`).
