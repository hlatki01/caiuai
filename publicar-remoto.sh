#!/bin/bash
# Executado no homelab por deploy.js. Nunca toca em data/ nem em .env, só faz cópia deles.
# uso: publicar-remoto.sh publicar|reverter <pasta do app> [pasta com a nova versão]
set -euo pipefail
ACAO=$1 APP=$2 NOVA=${3:-}
COPIAS="$APP-copias"
ITENS=(server.js provedores.js verificar-provedores.js package.json Dockerfile .dockerignore compose.yaml dist node_modules .versao .manifesto)

imagem() { (cd "$APP" && docker compose config --images | head -1); }
subir() { (cd "$APP" && docker compose up -d --no-build --wait --wait-timeout 120); }
inscricoes() { grep -c '"id"' "$APP/data/inscricoes.json" 2>/dev/null || true; }
limpar() { (cd "$APP" && rm -rf -- "${ITENS[@]}"); }

restaurar() {
  local copia=$1 img
  tar tzf "$copia/app.tar.gz" >/dev/null
  limpar
  tar xzf "$copia/app.tar.gz" -C "$APP"
  img=$(imagem)
  docker tag "$img:copia-$(basename "$copia")" "$img:latest"
  subir
  echo "Versão anterior restaurada ($(basename "$copia"))."
}

if [ "$ACAO" = reverter ]; then
  restaurar "$(cat "$COPIAS/ultima")"
  exit
fi

(cd "$NOVA" && sha256sum -c --quiet .manifesto)
umask 077
COPIA="$COPIAS/$(date +%Y%m%d-%H%M%S)"
mkdir -p "$COPIA"
existentes=()
for i in "${ITENS[@]}"; do [ ! -e "$APP/$i" ] || existentes+=("$i"); done
tar czf "$COPIA/app.tar.gz" -C "$APP" "${existentes[@]}"
tar czf "$COPIA/dados.tar.gz" -C "$APP" data .env
tar tzf "$COPIA/dados.tar.gz" >/dev/null
IMG=$(imagem)
docker tag "$IMG:latest" "$IMG:copia-$(basename "$COPIA")"
echo "$COPIA" > "$COPIAS/ultima"
echo "Cópia de segurança: $COPIA"

ANTES=$(inscricoes)
# A imagem é montada antes de mexer no que está no ar.
if ! (cd "$NOVA" && docker compose build --quiet); then
  docker tag "$IMG:copia-$(basename "$COPIA")" "$IMG:latest"
  echo "A imagem não pôde ser montada. Nada mudou em produção." >&2
  exit 1
fi
# Encadeado com && porque `set -e` encerraria o script antes de reverter.
if ! { limpar && cp -a "$NOVA/." "$APP/" && subir; }; then
  echo "Falha ao publicar. Revertendo..." >&2
  restaurar "$COPIA" >&2
  exit 1
fi
echo "Contêiner saudável. Inscrições: $ANTES antes, $(inscricoes) depois."
