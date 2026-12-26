# Testes

    npm test               # servidor: ciclo de vida dos avisos
    npm run typecheck
    npm run build && npm run test:e2e
    npm run homologacao    # http://localhost:3100

- **Navegador:** Chromium, Firefox, WebKit, tablet e celular em tema escuro. Cada teste sobe um servidor próprio em pasta descartável, sem o `.env`. Capturas em `test-results/`.
- **Homologação:** mesma imagem da produção, no Docker local, com Copel e Sanepar reais. Os dados somem ao parar.
- **Sem envios reais:** `homologacao/simulador.js` grava toda mensagem em `data/envios-simulados.jsonl` e bloqueia qualquer outro acesso externo. Nos testes, `data/cenario.json` define o que Copel e Sanepar respondem.
- Primeira vez na máquina: `npx playwright install chromium firefox webkit`.
