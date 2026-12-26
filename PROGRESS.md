# Progresso

**Etapa atual:** as 9 etapas do `ROADMAP.md` estão publicadas.
**Próximo passo:** as pendências abaixo, que dependem do dono do projeto, e acompanhar o histórico: o ranking de 7 dias aparece a partir de 02/01/2027.

## Testes executados em 26/12/2026
- Servidor 61/61. Navegador 125/125 em Chromium, Firefox, WebKit, tablet e celular escuro. Typecheck, build e auditoria sem vulnerabilidades.
- Acessibilidade: nenhuma violação WCAG 2.2 A ou AA apontada pelo axe nas telas principais.
- Lighthouse no celular, em produção: cidade 96, início 92, ranking 92, mapa 89 (medianas; cidade medida uma vez). O fundo do estado inteiro no celular sai de `public/fundo`; com as imagens do OpenStreetMap a nota era 79. Acessibilidade 100. SEO 100 no local e 92 em produção, porque o Lighthouse não reconhece a linha `Content-Signal` que o Cloudflare põe no `robots.txt`.
- Web Push real, com a página aberta e fechada: Chrome no Windows (serviço do Google), Firefox no Windows (serviço da Mozilla, 5 rodadas em 5) e Chrome em Android 14 emulado (11 rodadas completas). Uma rodada parou depois de ligar os avisos, sem mostrar a causa. As demais tentativas nem chegaram ao CaiuAI: o emulador congela ou fecha sozinho depois de poucas rodadas.
- Números do painel comparados com a lista da Copel na mesma hora: consumidores, interrupções e municípios idênticos em 5 leituras. Outras 2 não tinham a versão correspondente capturada.
- Reversão no homelab: voltou à versão anterior e publicou de novo, com inscrições e relatos intactos. Nas duas trocas, 5 de 129 consultas falharam.
- Carga local, com o volume do estado e 40 conexões: 1.589 pedidos por segundo, 95% em até 79 ms, nenhuma falha.
- Cópia do Azure restaurada e idêntica à produção.

## Não testado
- Web Push em celular físico e no Safari (exige aparelho da Apple), e leitores de tela com pessoas.

## Pendências do dono do projeto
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
- O Google às vezes responde 410 nos primeiros segundos de uma assinatura de push válida, e o servidor a apagava. Agora tenta de novo por 10 minutos antes de descartar.
- A política de segurança bloqueou o Cloudflare Web Analytics por alguns minutos na primeira publicação. Corrigido.
