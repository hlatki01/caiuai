#!/bin/bash
# Roda no homelab pelo cron. Envia data/ e .env para o destino "caiuai-backup" do ~/.ssh/config
# e só considera feito depois de conferir o que chegou. Guarda 30 dias.
set -euo pipefail
APP=/home/hlatki/caiuai
NOME="caiuai-$(date +%Y%m%d-%H%M%S).tar.gz"
LOCAL=$(mktemp)
trap 'rm -f "$LOCAL"' EXIT
falhou() { echo "$(date '+%F %T') FALHOU na linha $1" >&2; }
trap 'falhou $LINENO' ERR

tar czf "$LOCAL" -C "$APP" data .env
SOMA=$(sha256sum < "$LOCAL" | cut -d' ' -f1)
RECEBIDA=$(ssh -o BatchMode=yes caiuai-backup "umask 077; mkdir -p caiuai-copias && cd caiuai-copias && cat > $NOME.parcial && sha256sum < $NOME.parcial" < "$LOCAL" | cut -d' ' -f1)
[ "$SOMA" = "$RECEBIDA" ]
ssh -n -o BatchMode=yes caiuai-backup "cd caiuai-copias && mv $NOME.parcial $NOME && find . -maxdepth 1 -name 'caiuai-*.tar.gz*' -mtime +30 -delete"
echo "$(date '+%F %T') ok $NOME $(stat -c %s "$LOCAL") bytes"
