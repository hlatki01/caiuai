#!/bin/bash
# Executado no homelab por deploy.js. Nunca altera data/, .env nem o banco, só faz cópia deles.
# uso: publicar-remoto.sh publicar|reverter <pasta do app> [pasta com a nova versão]
set -euo pipefail
ACAO=$1 APP=$2 NOVA=${3:-}
COPIAS="$APP-copias"
ITENS=(server.js provedores.js verificar-provedores.js package.json package-lock.json Dockerfile .dockerignore compose.yaml servidor migracoes dist node_modules .versao .manifesto)

imagem() { echo "$(cd "$APP" && docker compose config --format json | sed -n 's/^ *"name": "\([^"]*\)",*$/\1/p' | head -1)-caiuai"; }
banco() { (cd "$APP" && docker compose exec -T banco "$@"); }
tem_banco() { (cd "$APP" && docker compose ps --services --status running 2>/dev/null | grep -qx banco); }
subir() { (cd "$APP" && docker compose up -d --no-build --wait --wait-timeout 120); }
inscricoes() { if tem_banco; then banco psql -U caiuai -Atc 'select count(*) from inscricoes where confirmado' 2>/dev/null || echo '?'; else grep -c '"confirmado": true' "$APP/data/inscricoes.json" || true; fi; }
limpar() { (cd "$APP" && rm -rf -- "${ITENS[@]}"); }

restaurar() {
  local copia=$1 img volume="" banco_id=""
  tar tzf "$copia/app.tar.gz" >/dev/null
  # De volta à versão que usava arquivos JSON, o banco ficaria desatualizado e a próxima
  # publicação não importaria os arquivos de novo. Guarda um dump e descarta o banco no fim.
  if tem_banco && ! tar tzf "$copia/app.tar.gz" | grep '^servidor/' >/dev/null; then
    banco pg_dump -U caiuai -Fc caiuai > "$copia/banco-descartado.dump"
    banco_id=$(cd "$APP" && docker compose ps -q banco)
    volume=$(docker inspect -f '{{range .Mounts}}{{if eq .Type "volume"}}{{.Name}}{{end}}{{end}}' "$banco_id")
  fi
  limpar
  tar xzf "$copia/app.tar.gz" -C "$APP"
  img=$(imagem)
  docker tag "$img:copia-$(basename "$copia")" "$img:latest"
  subir
  if [ -n "$volume" ]; then
    docker rm -f "$banco_id" >/dev/null
    docker volume rm "$volume" >/dev/null
  fi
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
if tem_banco; then
  banco pg_dump -U caiuai -Fc caiuai > "$COPIA/banco.dump"
  banco pg_restore -l < "$COPIA/banco.dump" >/dev/null
fi
IMG=$(imagem)
docker tag "$IMG:latest" "$IMG:copia-$(basename "$COPIA")"
echo "$COPIA" > "$COPIAS/ultima"
echo "Cópia de segurança: $COPIA"

ANTES=$(inscricoes)
# Senha do banco: criada uma vez, nunca sai do servidor. O contêiner do banco usa outro usuário e precisa ler.
if [ ! -s "$APP/segredos/banco" ]; then
  mkdir -p "$APP/segredos"
  head -c 32 /dev/urandom | base64 | tr -d "/+=\n" > "$APP/segredos/banco"
  chmod 700 "$APP/segredos"; chmod 644 "$APP/segredos/banco"
fi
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
echo "Contêiner saudável. Inscrições confirmadas: $ANTES antes, $(inscricoes) depois."
