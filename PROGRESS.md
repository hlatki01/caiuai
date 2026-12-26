# Progresso

**Etapa atual:** as 9 etapas do `ROADMAP.md` estão publicadas.
**Próximo passo:** as pendências abaixo, que dependem do dono do projeto, e acompanhar o histórico: o ranking de 7 dias aparece a partir de 02/01/2027.

## Testes executados em 26/12/2026
- Servidor 60/60. Navegador 115/115 em Chromium, Firefox, WebKit, tablet e celular escuro. Typecheck, build e auditoria sem vulnerabilidades.
- Acessibilidade: nenhuma violação WCAG 2.2 A ou AA apontada pelo axe nas telas principais.
- Lighthouse no celular: início 98, cidade 97, ranking 96, mapa 84 (limitado pelas imagens do OpenStreetMap). Acessibilidade e SEO 100.
- Carga local, com o volume do estado e 40 conexões: 1.589 pedidos por segundo, 95% em até 79 ms, nenhuma falha.
- Cópia do Azure restaurada e idêntica à produção.

## Não testado
- Web Push em aparelho físico, leitores de tela com pessoas e reversão executada no próprio homelab (só no ensaio local).

## Pendências do dono do projeto
- Criar o acesso ao `/admin` (`DEPLOY.md`).
- Revisão jurídica da privacidade e dos termos, com um contato privado para pedidos da LGPD.

## Decisões
- Sem conta obrigatória, sem serviços pagos, internet só por relatos.
- PostgreSQL próprio, com a fila de avisos nele. Sem Redis.
- `/admin` com senha e autenticador no próprio sistema, por falta de preferência entre isso e o Cloudflare Access.
- Água só nos endereços com aviso ativo: a Sanepar recusa a consulta do estado inteiro e não contornamos.
- Código público em https://github.com/hlatki01/caiuai, com testes a cada envio. A publicação continua manual.

## Problemas encontrados
- A primeira versão da reversão automática não disparava. O ensaio revelou e foi corrigida.
- A Copel tira e devolve a mesma ocorrência. Nos primeiros 50 minutos de coleta isso criou cerca de 50 linhas repetidas no histórico, que foram mantidas. Desde a regra nova, publicada às 14:03 UTC, nenhuma outra apareceu.
- A política de segurança bloqueou o Cloudflare Web Analytics por alguns minutos na primeira publicação. Corrigido.
