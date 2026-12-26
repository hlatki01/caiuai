# Cópias de segurança

- **Diária, fora do homelab:** às 03:30 UTC (00:30 em Brasília) o cron roda `backup.sh`, que envia `data/` e `.env` para um servidor no Azure, confere a soma e guarda 30 dias em `~/caiuai-copias/`. O destino é o apelido `caiuai-backup` no `~/.ssh/config` do homelab.
- **A cada publicação, no homelab:** `/home/hlatki/caiuai-copias/<data>/`, com `dados.tar.gz` e `app.tar.gz`.

Conferir: `tail /home/hlatki/caiuai-copias/backup.log` no homelab. Ainda não há aviso automático de falha (etapa 9).
As cópias contêm senhas e contatos e não são criptografadas: o acesso ao destino precisa continuar restrito.

## Restaurar
Substitui inscrições e relatos feitos depois da cópia. No homelab:

    cd /home/hlatki/caiuai
    ssh caiuai-backup 'ls caiuai-copias'
    ssh caiuai-backup 'cat caiuai-copias/<arquivo>' > /tmp/copia.tar.gz && tar tzf /tmp/copia.tar.gz
    docker compose stop
    cp -a data data-antes-da-restauracao
    tar xzf /tmp/copia.tar.gz data
    docker compose start && rm /tmp/copia.tar.gz

Restauração testada em 26/12/2026: arquivos idênticos aos de produção.
