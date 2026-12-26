# Etapas

Cada etapa é publicada sozinha, com testes, cópia de segurança e reversão. Entre parênteses, as fases do `MASTER_PLAN.md`.

1. **Base segura** (0): git, homologação, testes de navegador, publicação com reversão, documentos.
2. **PostgreSQL** (1): migrations, importação dos JSON preservando ids, tokens e vínculos, backup diário com restauração testada.
3. **Coleta e histórico** (2): Copel a cada 2 min, Sanepar a cada 10 min, com registro das lacunas de monitoramento.
4. **Avisos e PWA** (3 e 4): fila persistente, Web Push, eventos por local e canal, horário silencioso, lembretes, resumos, central.
5. **Meus locais** (5): apelidos, ícones, favoritos, ordem e sincronização opcional por link no e-mail.
6. **Painel, mapa e estatísticas** (6 e 7): indicadores, mapa estadual, linha do tempo e histórico por endereço.
7. **Comunidade e internet** (8): radar, antispam, moderação e relatos por operadora.
8. **Alcance** (9 e 10): cartão para compartilhar, páginas por cidade e bairro, sitemap e ranking com cobertura mínima.
9. **Administração e fechamento** (11 a 13): `/admin`, LGPD, acessibilidade, desempenho e validação final.

Critério para encerrar uma etapa: testes críticos 100% aprovados, celular e tema escuro conferidos, produção verificada e reversão disponível.
