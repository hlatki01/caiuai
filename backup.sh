#!/bin/bash
# Roda no homelab pelo cron. Envia o banco, data/ e .env para o destino "caiuai-backup" do ~/.ssh/config
# e só considera feito depois de conferir o que chegou. Guarda 30 dias.
set -euo pipefail
APP=/home/hlatki/caiuai
NOME="caiuai-$(date +%Y%m%d-%H%M%S).tar.gz"
TEMP=$(mktemp -d)
trap 'rm -rf "$TEMP"' EXIT
trap 'echo "$(date "+%F %T") FALHOU na linha $LINENO" >&2' ERR
banco() { (cd "$APP" && docker compose exec -T banco "$@"); }

banco pg_dump -U caiuai -Fc caiuai > "$TEMP/banco.dump"
banco pg_restore -l < "$TEMP/banco.dump" > /dev/null
tar czf "$TEMP/copia.tar.gz" -C "$TEMP" banco.dump -C "$APP" data .env segredos
SOMA=$(sha256sum < "$TEMP/copia.tar.gz" | cut -d' ' -f1)
RECEBIDA=$(ssh -o BatchMode=yes caiuai-backup "umask 077; mkdir -p caiuai-copias && cd caiuai-copias && cat > $NOME.parcial && sha256sum < $NOME.parcial" < "$TEMP/copia.tar.gz" | cut -d' ' -f1)
[ "$SOMA" = "$RECEBIDA" ]
ssh -n -o BatchMode=yes caiuai-backup "cd caiuai-copias && mv $NOME.parcial $NOME && find . -maxdepth 1 -name 'caiuai-*.tar.gz*' -mtime +30 -delete"
BYTES=$(stat -c %s "$TEMP/copia.tar.gz")
banco psql -U caiuai -qc "insert into configuracoes (chave, valor) values ('ultimo_backup', jsonb_build_object('em', now(), 'bytes', $BYTES))
  on conflict (chave) do update set valor = excluded.valor"
echo "$(date '+%F %T') ok $NOME $BYTES bytes"
