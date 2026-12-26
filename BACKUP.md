# Cópias de segurança

- **Diária, fora do homelab:** às 03:30 UTC (00:30 em Brasília) o cron roda `backup.sh`, que envia o banco (`pg_dump`), `data/`, `segredos/` e `.env` para um servidor no Azure, confere a soma e guarda 30 dias em `~/caiuai-copias/`. O destino é o apelido `caiuai-backup` no `~/.ssh/config` do homelab.
- **A cada publicação, no homelab:** `/home/hlatki/caiuai-copias/<data>/`, com o banco, os dados e a aplicação.

Conferir: `tail /home/hlatki/caiuai-copias/backup.log` no homelab. A visão geral do `/admin` mostra a última cópia e marca "atrasada" depois de 26 horas.
As cópias contêm senhas e contatos e não são criptografadas: o acesso ao destino precisa continuar restrito.

## Restaurar
Substitui inscrições e relatos feitos depois da cópia. No homelab:

    cd /home/hlatki/caiuai
    ssh caiuai-backup 'ls caiuai-copias'
    ssh caiuai-backup 'cat caiuai-copias/<arquivo>' > /tmp/copia.tar.gz && tar tzf /tmp/copia.tar.gz
    mkdir /tmp/copia && tar xzf /tmp/copia.tar.gz -C /tmp/copia
    docker compose stop caiuai
    docker compose exec -T banco pg_dump -U caiuai -Fc caiuai > ~/antes-da-restauracao.dump
    docker compose exec -T banco pg_restore -U caiuai -d caiuai --clean --if-exists --no-owner --single-transaction < /tmp/copia/banco.dump
    docker compose start caiuai && rm -r /tmp/copia /tmp/copia.tar.gz

Restauração do formato atual testada em 26/12/2026: a cópia baixada do Azure foi restaurada em um PostgreSQL descartável, com inscrições e relatos idênticos aos de produção.
