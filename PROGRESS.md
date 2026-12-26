# Progresso

**Etapa atual:** 1, base segura. Concluída e publicada.
**Última publicação:** 26/12/2026, `producao-2026-12-26-1-g1e75eb2`, com 4 inscrições antes e depois e um único erro 502 durante a troca.
**Próximo passo:** etapa 2, PostgreSQL.

## Concluído
- Git, documentos, homologação, testes de navegador e script de publicação com reversão.

## Testes executados em 26/12/2026
- Servidor 14/14, navegador 50/50, typecheck, build e auditoria sem vulnerabilidades.
- Ensaio da publicação no Docker local: versão boa entra; quebrada volta sozinha; corrompida e a que não compila não entram; reversão manual funciona; dados e `.env` intactos.

## Decisões
- Sem conta obrigatória, sem serviços pagos, internet começa por relatos.
- PostgreSQL próprio, com a fila de avisos nele. Sem Redis.
- Código público em https://github.com/hlatki01/caiuai, com testes a cada envio. A publicação continua manual.
- Cópia diária em um servidor do Azure, pelo cron do homelab (`BACKUP.md`). Restauração testada em 26/12/2026.
- Toda publicação pede o OK do dono do projeto.

## Aguardando decisão
- `/admin` por Cloudflare Access ou senha com TOTP (etapa 9).

## Problemas encontrados
- A primeira versão da reversão automática não disparava. O ensaio revelou e foi corrigida.
