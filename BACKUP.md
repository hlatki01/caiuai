# Cópias de segurança

- **Hoje:** uma cópia a cada publicação, em `/home/hlatki/caiuai-copias/<data>/`: `dados.tar.gz` (`data/` e `.env`) e `app.tar.gz`.
- **Ainda falta (etapa 2):** cópia diária automática, teste de restauração e destino fora do homelab. Hoje, uma falha do disco leva os dados e as cópias.

Restaurar os dados substitui inscrições e relatos feitos depois da cópia:

    cd /home/hlatki/caiuai && docker compose stop
    cp -a data "data-antes-da-restauracao"
    tar xzf ../caiuai-copias/<data>/dados.tar.gz data
    docker compose start
