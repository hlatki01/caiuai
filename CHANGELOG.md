# Mudanças

## Portal das operadoras (28/12/2026)
- A parte de internet leva ao portal da ESAQ, onde as operadoras informam manutenções programadas e quedas grandes.

## Avisos de dados que faltam (27/12/2026)
- Em 37 cidades, a consulta, a página da cidade e o resumo avisam que uma parte dos moradores é de outra empresa ou de cooperativa rural, sem dados aqui.
- Nas 55 cidades em que a água não é da Sanepar, aparece "sem dados", e não "sem interrupção". Vale também para o resumo, o histórico, o mapa e o cartão de compartilhar.
- Paradas da Sanepar em Pontal do Paraná não aparecem mais como falta de água na Ilha do Mel, em Paranaguá.

## Outras empresas e água por cidade (26/12/2026)
- Sete cidades em que a maioria não é cliente da Copel mostram a empresa certa e o telefone. Sem leitura dela, aparece "sem dados", e não "sem interrupção".
- Campo Largo passa a usar os dados da Cocel, por bairro.
- Água lida por cidade: todas em cerca de 30 minutos, e na hora quando alguém pesquisa. O histórico deixa de depender de aviso ativo.
- A Sanepar não recebe mais as coordenadas de quem consulta. O endereço é conferido no servidor, pela área da parada.
- Aviso de água por bairro também vale quando a parada pega só uma parte dele.
- O mapa marca as cidades com energia sem dados, e o ranking não as inclui.

## Administração (26/12/2026)
- O acesso ao `/admin` usa só nome e senha. O código do autenticador foi retirado.
- Login centralizado e sem rolagem.
- Os botões de testar canal em Meus locais só aparecem para o admin, e o teste vai para os contatos dele, guardados em `configuracoes` (`contatos_teste`).
- Aviso de privacidade e cookies na primeira visita, com opção de recusar a contagem de visitas.
- Aceite da política e dos termos obrigatório para avisos por e-mail e WhatsApp e para a conta, com data e versão guardadas.
- Quem só consulta não recebe mais cookie nosso.
- Aba Acessos: visitantes, páginas, consultas, cidades, origens, aparelhos e horários, de 24 horas a 12 meses.
- Aba Envios: avisos por hora ou dia, por canal, tipo e cidade, tempo até enviar, confirmação no aparelho, fila, falhas e últimos envios.

## Mapa do estado (26/12/2026)
- Mesmo desenho do mapa da cidade: largura total, fundo cinza, círculos com a quantidade e cartão com as cidades.
- Lista de todas as cidades com problema, com busca e páginas de 25.
- No celular, o fundo do estado inteiro sai do próprio site, em cinza e mais leve.
- Resposta cortada por queda de conexão mostra um aviso, em vez de quebrar a tela.
- Início: a água e os relatos não mostram mais um "0" que parecia valer para o Paraná inteiro.
- A atualização automática não fecha mais o cartão aberto, e desligamento que ainda vai começar não conta como consumidor sem energia.

## Etapa 9: administração e fechamento (26/12/2026)
- `/admin` com senha, autenticador, dois papéis, moderação, reenvio de avisos, títulos e registro.
- Política de privacidade, termos, download e exclusão dos dados.
- Ocorrência que some da lista da Copel e volta em seguida não encerra mais, para não gerar aviso falso de normalização.
- Notificação: recusa passageira do Google logo após ativar não apaga mais a assinatura.
- Conferência automática de acessibilidade, medição de desempenho e teste de carga local.

## Etapas 4 a 8 (26/12/2026)
- Aplicativo instalável, com última consulta disponível sem conexão e notificações com a página fechada.
- Preferências por local e canal: eventos, horário silencioso, dias, frequência, resumo, lembretes, pausa e teste.
- Central de avisos no sino, apelidos, ícones, favoritos, ordem e conta opcional.
- Painel e mapa do estado, linha do tempo, contagem até a previsão e histórico do endereço.
- Relatos de internet por operadora e radar de relatos concentrados.
- Cartão para compartilhar, páginas de cidade e bairro, ranking com metodologia e sitemap.

## Etapas 2 e 3: banco, coleta e fila (26/12/2026)
- PostgreSQL com importação das inscrições e relatos existentes.
- Histórico de cada ocorrência e registro do tempo realmente acompanhado.
- Fila de avisos que sobrevive a reinícios, com novas tentativas e sem duplicar.
- Falha de uma fonte não atrasa mais os avisos da outra, e mudança de previsão passou a avisar.

## Etapa 1: base segura (26/12/2026)
- Histórico no git a partir da versão que estava em produção.
- Testes de navegador em cinco perfis e homologação sem envios reais.
- Publicação com cópia de segurança, conferência do site e reversão.
- Nenhuma mudança visível para quem usa o site.
