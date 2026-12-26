# Segurança

- **Segredos:** só no `.env` e em `segredos/`, fora do git e da imagem. O do servidor e o local são independentes. As chaves do Web Push nascem no banco.
- **Canais:** e-mail e WhatsApp só recebem avisos após confirmação por link de uso único, válido por 30 minutos. O link da conta vale 15 minutos.
- **Conta:** só leva para outros aparelhos os canais confirmados naquele navegador. Digitar o contato de outra pessoa não dá acesso a ele.
- **Administração:** senha aleatória de 120 bits gerada pelo servidor (scrypt), sem segundo fator, até 10 tentativas de acesso por IP a cada 15 minutos, sessão de 8 horas, papéis e registro de cada alteração. Contatos aparecem mascarados. Não existe acesso padrão.
- **Aceite:** e-mail, WhatsApp e conta só são aceitos com a política e os termos marcados; data e versão ficam na inscrição e na conta. Ao mudar a política, atualize `VERSAO_DO_ACEITE` em `servidor/inscricoes.js` e a data em `src/paginas/Textos.tsx`.
- **Pedidos:** limite por IP, checagem de origem nos POST, cookies `HttpOnly` e `Secure`, política de segurança de conteúdo (CSP). A única exceção externa de script é o Cloudflare Web Analytics.
- **Contêiner:** sem root, somente leitura e sem privilégios extras. O banco não abre porta para fora.
- **Antispam:** relatos limitados por aparelho e por um hash do IP que muda todo dia e é apagado em 7 dias.

## Dados pessoais
Baixar e apagar ficam em "Usar em outros aparelhos e meus dados". Prazos: avisos 90 dias, visitas 12 meses (sem IP, rua ou bairro), cópias 30 dias, registro da administração 1 ano. `inscricoes` e as cópias contêm e-mails e telefones: não leve para testes, registros ou conversas.

Pendente: revisão jurídica da política de privacidade e dos termos, e um contato privado para pedidos da LGPD.
