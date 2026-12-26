# CaiuAI

Consulta, histórico e avisos de falta de energia (Copel), água (Sanepar) e internet (relatos) por rua ou bairro, em todo o Paraná.
No ar em https://caiuai.guilhermeh.me.

    npm ci
    docker compose -f homologacao/compose.teste.yaml up -d --wait   # PostgreSQL local
    npm run build && npm start     # http://127.0.0.1:3000 (usa o .env, veja .env.example)
    npm run dev                    # interface em :5173, com a API em :3000

Para continuar o trabalho, leia `PROGRESS.md` (onde paramos), `ROADMAP.md` (etapas) e `MASTER_PLAN.md` (escopo completo).
Demais guias: `ARCHITECTURE.md`, `TESTING.md`, `DEPLOY.md`, `BACKUP.md`, `SECURITY.md` e `CHANGELOG.md`.
