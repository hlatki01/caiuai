# Segurança

- Segredos ficam só no `.env`, fora do git e da imagem. O do servidor e o local são independentes.
- E-mail e WhatsApp só recebem avisos após confirmação por link de uso único, válido por 30 minutos.
- Limite de requisições por IP, checagem de origem nos POST, cookie `HttpOnly` com `Secure` em produção.
- O contêiner roda sem root, em somente leitura e sem privilégios extras.
- `inscricoes.json` contém e-mails e telefones: não copie para testes, registros ou conversas.

Pendente: política de privacidade, termos, exportação e exclusão de dados (LGPD, com revisão jurídica) e `/admin` com segundo fator.
