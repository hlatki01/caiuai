# Testes

    npm test               # servidor, com PostgreSQL de teste no Docker
    npm run typecheck
    npm run build && npm run test:e2e
    npm run homologacao    # http://localhost:3100
    node homologacao/carga.js 40 12          # carga local: conexões e segundos
    node homologacao/carga.js 1 1 manter     # deixa no ar para o Lighthouse

- **Navegador:** Chromium, Firefox, WebKit, tablet e celular em tema escuro. Cada teste sobe servidor e banco próprios, sem o `.env`. Capturas em `test-results/`.
- **Acessibilidade:** axe com as regras WCAG 2.2 A e AA nas telas principais. Qualquer violação reprova.
- **Homologação:** mesma imagem da produção, no Docker local, com Copel e Sanepar reais. Os dados somem ao parar.
- **Sem envios reais:** `homologacao/simulador.js` grava toda mensagem em arquivo e bloqueia qualquer outro acesso externo. `data/cenario.json` define o que as fontes respondem.
- Primeira vez na máquina: `npx playwright install chromium firefox webkit`.

    node homologacao/push-real.js            # entrega real de Web Push em um Chrome descartável

Não coberto: Web Push em celular físico. Confira com o botão "Testar Desktop".
