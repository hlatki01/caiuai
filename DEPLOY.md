# Publicação

Produção: contêineres `caiuai-caiuai-1` e `caiuai-banco-1` em `homelab:/home/hlatki/caiuai`, exposto pelo Cloudflare Tunnel.

    npm run deploy                   # valida e compara com o servidor, sem publicar
    npm run deploy -- --publicar     # valida, copia, publica e confere o site
    npm run deploy -- --reverter     # volta à versão anterior

`CAIUAI_SERVIDOR=homelab-lan` antes do comando usa a rede local quando o Tailscale estiver desligado.

1. Exige tudo registrado no git e roda testes, typecheck, auditoria de dependências, build e testes de navegador.
2. Para se algum arquivo do servidor foi alterado desde a última publicação (`.manifesto`).
3. Guarda aplicação, banco, dados, `.env` e imagem em `/home/hlatki/caiuai-copias/`.
4. Monta a imagem antes de trocar os arquivos e espera o contêiner ficar saudável.
5. Confere o site público. Qualquer falha depois da troca reverte sozinha.

## Migrações
Rodam ao iniciar. Cada uma só acrescenta colunas e tabelas, para a versão anterior continuar funcionando depois de uma reversão. Remova o que ficou sem uso só na publicação seguinte.

## Acesso à administração
No homelab, em `/home/hlatki/caiuai`. Mostra a senha e a chave do autenticador uma única vez; repetir o comando troca as duas:

    docker compose exec caiuai node servidor/criar-admin.js <nome> <admin|moderador>

## Dados
`data/`, `segredos/` e `.env` nunca são enviados nem substituídos. A reversão mantém os dados atuais.
As cópias não são apagadas automaticamente: cada uma ocupa cerca de 1 MB, mais a imagem marcada `copia-*`.
