# PROJETO CAIUAI — EVOLUÇÃO COMPLETA E2E

Atue como arquiteto de software sênior, engenheiro full-stack,
especialista em UX/UI, DevOps e QA.

Sua missão é evoluir o CaiuAI para uma plataforma completa de
monitoramento de interrupções de serviços essenciais no Paraná.

## 1. CONTEXTO ATUAL

Projeto local: D:\Projetos\caiuai
Produção: https://caiuai.guilhermeh.me
Servidor SSH: homelab
Diretório remoto: /home/hlatki/caiuai

Stack atual:
- React + TypeScript + Vite
- Tailwind CSS
- Node.js
- Leaflet
- Docker Compose
- Cloudflare Tunnel
- SMTP
- Evolution API para WhatsApp
- Persistência em arquivos JSON
- Integrações com Copel, Sanepar, IBGE, Esri e ViaCEP

Antes de implementar qualquer funcionalidade, analise integralmente
o código existente, a arquitetura, os componentes, os testes e a
infraestrutura disponível.

Preserve todas as funcionalidades existentes, inscrições,
preferências, histórico, credenciais e dados de produção.

Não recrie o projeto do zero.

## 2. OBJETIVO

Transformar o CaiuAI em uma plataforma moderna, rápida, confiável,
responsiva e acessível para consultar, acompanhar e receber alertas
sobre interrupções de energia, água e internet.

Priorizar simplicidade, utilidade pública e experiência mobile.

Implementar todas as funcionalidades de ponta a ponta, incluindo
frontend, backend, banco de dados, integrações, testes e publicação.

## 3. BANCO DE DADOS E ARQUITETURA

- Implantar PostgreSQL em container dedicado.
- Migrar os dados JSON existentes sem perdas.
- Criar migrations versionadas e reversíveis.
- Implementar backup automático e testar restauração.
- Separar responsabilidades do server.js em módulos.
- Criar processamento de tarefas em segundo plano.
- Implementar fila persistente de notificações.
- Implementar deduplicação e idempotência.
- Criar cache inteligente das consultas externas.
- Evitar consultas repetidas para o mesmo endereço.
- Implementar retentativas com backoff e limites.
- Monitorar consumo de CPU, memória e armazenamento.

Estruturar entidades para:
- Usuários e dispositivos.
- Locais salvos.
- Inscrições e canais confirmados.
- Preferências de notificações.
- Ocorrências oficiais.
- Relatos comunitários.
- Histórico de interrupções.
- Notificações e tentativas de entrega.
- Assinaturas Web Push.
- Operadoras de internet.
- Auditoria administrativa.

Preservar os identificadores e vínculos necessários para que os
usuários atuais não precisem cadastrar tudo novamente.

## 4. DASHBOARD NA PÁGINA INICIAL

Adicionar indicadores dinâmicos abaixo da busca principal.

Exibir:
- Interrupções de energia em andamento.
- Interrupções de água em andamento.
- Municípios afetados.
- Consumidores afetados, quando informado.
- Relatos da comunidade nas últimas 24 horas.
- Última atualização das fontes.

Cada indicador deve permitir abrir os resultados correspondentes.

Implementar estados de carregamento, indisponibilidade, dados
desatualizados e ausência de ocorrências.

Nunca apresentar dados fictícios em produção.
Nunca interpretar indisponibilidade da API como ausência de falhas.

## 5. MAPA ESTADUAL EM TEMPO REAL

Criar um mapa interativo de todo o Paraná.

Funcionalidades:
- Visualização dos 399 municípios.
- Agrupamento de marcadores.
- Camada de energia.
- Camada de água.
- Camada de internet.
- Camada de relatos comunitários.
- Interrupções programadas e emergenciais.
- Filtros por município, serviço e situação.
- Busca por endereço.
- Localização atual mediante autorização.
- Modo tela cheia.
- Legenda interativa.
- Atualização automática.
- Visualização de áreas afetadas quando disponíveis.
- Detalhes de cada ocorrência ao clicar.
- Integração com os mapas municipais existentes.

Utilizar geometrias oficiais quando disponíveis.

Validar a possibilidade de obter dados estaduais completos da Sanepar
sem sobrecarregar o serviço. Caso não seja possível, apresentar
claramente a cobertura efetivamente monitorada.

Não inventar polígonos, áreas afetadas ou precisão geográfica.

## 6. HISTÓRICO E ESTATÍSTICAS POR ENDEREÇO

Implementar histórico de ocorrências por rua, bairro e município.

Disponibilizar períodos:
- 24 horas.
- 7 dias.
- 30 dias.
- 90 dias.
- 12 meses.
- Período personalizado.

Exibir:
- Quantidade de interrupções.
- Tempo médio de normalização.
- Tempo total de indisponibilidade.
- Maior interrupção registrada.
- Dias e horários com mais ocorrências.
- Comparação com períodos anteriores.
- Disponibilidade estimada do serviço.
- Histórico cronológico.
- Gráficos interativos.

Separar dados oficiais dos relatos comunitários.

Considerar apenas os períodos efetivamente monitorados e apresentar
lacunas de cobertura. Não fabricar histórico retroativo.

## 7. PREVISÃO DE RETORNO

Para ocorrências em andamento, apresentar:
- Horário de início.
- Tempo transcorrido.
- Previsão oficial de retorno.
- Contagem regressiva.
- Alterações na previsão.
- Situação da equipe, quando disponível.
- Última atualização.
- Linha do tempo da ocorrência.

Quando uma previsão expirar sem confirmação, mostrar
"Previsão ultrapassada. Aguardando atualização".

Nunca declarar normalização apenas porque o horário previsto passou.

## 8. NOTIFICAÇÕES AVANÇADAS

Preservar os canais atuais:
- Desktop.
- E-mail.
- WhatsApp.

Adicionar Web Push para dispositivos compatíveis.

Permitir configurar individualmente, por local e por canal:
- Falta de energia.
- Falta de água.
- Falta de internet.
- Serviço normalizado.
- Alteração da previsão.
- Manutenção programada.
- Relatos comunitários.
- Alertas de agravamento.

Implementar:
- Horário silencioso.
- Dias da semana.
- Frequência máxima.
- Pausa temporária.
- Resumo diário e semanal opcional.
- Lembretes de manutenção com 24h, 6h e 1h de antecedência.
- Botão para enviar notificação de teste.
- Histórico de entregas.
- Preferências globais e individuais.
- Cópia de configurações entre locais.
- Indicadores de canal confirmado, pendente, pausado ou indisponível.

Garantir que:
- Alertas desativados ou excluídos não gerem novos envios.
- A situação seja revalidada imediatamente antes do envio.
- A primeira leitura estabeleça uma referência sem disparar alertas.
- Não ocorram mensagens duplicadas.
- Uma falha de consulta não gere normalização falsa.
- Alterações de previsão sejam detectadas.
- Cada canal possa falhar e ser reenviado independentemente.
- Canais confirmados possam ser reutilizados com segurança.
- Copiar configurações não envie novas confirmações.
- Mensagens de teste sejam claramente identificadas.
- Testes reais de envio ocorram somente mediante autorização.

## 9. PWA E NOTIFICAÇÕES EM SEGUNDO PLANO

Transformar o CaiuAI em aplicativo instalável.

Implementar:
- Manifest.
- Service Worker.
- Ícones personalizados.
- Ícones maskable.
- Tela de instalação.
- Orientações para Android, iOS e desktop.
- Web Push com VAPID.
- Gerenciamento de assinaturas por dispositivo.
- Renovação e remoção de assinaturas inválidas.
- Notificações com o site fechado em ambientes compatíveis.
- Abertura do endereço relacionado ao clicar na notificação.
- Aviso de nova versão disponível.
- Interface offline com indicação de dados desatualizados.

Evitar duplicação entre Web Push e as notificações atuais.

Não armazenar respostas sensíveis ou links de confirmação no cache.

Respeitar as limitações reais de cada navegador e sistema operacional.

## 10. MEUS LOCAIS

Evoluir a seção existente.

Permitir:
- Apelidos como Casa, Trabalho, Empresa e Casa dos pais.
- Ícones personalizados.
- Favoritos.
- Reordenação.
- Edição de apelidos.
- Busca entre locais salvos.
- Visualização rápida da situação atual.
- Última ocorrência.
- Histórico individual.
- Configuração granular de notificações.
- Copiar configurações de outro local.
- Testar canais individualmente.
- Pausar por período determinado.
- Ativar ou pausar todos os locais.
- Remover com confirmação.

Manter a utilização sem cadastro obrigatório.

Oferecer conta opcional por link mágico de e-mail para sincronização
segura de locais e preferências entre dispositivos.

## 11. CENTRAL DE NOTIFICAÇÕES

Criar uma central acessível pelo sino no cabeçalho.

Exibir:
- Notificações recentes.
- Contador de não lidas.
- Histórico por endereço.
- Filtros por serviço e período.
- Marcar como lida.
- Marcar todas como lidas.
- Abrir ocorrência relacionada.
- Canal utilizado.
- Situação de entrega quando conhecida.

Distinguir mensagem enviada, aceita pelo provedor e efetivamente
entregue, conforme os dados disponíveis.

## 12. COMUNIDADE E RADAR COLABORATIVO

Melhorar o sistema comunitário existente.

Implementar:
- Relatos em tempo real.
- Confirmação de que o problema continua.
- Confirmação de normalização.
- Quantidade de pessoas afetadas.
- Agrupamento de relatos próximos.
- Detecção de concentração anormal de relatos.
- Indicador de possível interrupção.
- Evolução temporal.
- Filtros por serviço.
- Proteção contra spam e manipulação.
- Moderação administrativa.

Classificar claramente:
- Ocorrência oficial.
- Ocorrência comunitária.
- Possível ocorrência em investigação.
- Ocorrência normalizada.

Preservar a privacidade dos participantes.
Não divulgar endereços residenciais precisos de usuários.

## 13. MONITORAMENTO DE INTERNET

Adicionar internet como terceiro serviço.

Implementar:
- Seleção de operadora.
- Cadastro de provedores regionais.
- Relatos de indisponibilidade.
- Internet lenta.
- Oscilação.
- Perda de conexão.
- Histórico por operadora.
- Mapa de relatos por região.
- Alertas por operadora e local.
- Ranking baseado em amostras suficientes.

Começar com relatos comunitários.

Investigar integrações oficiais e autorizadas com provedores.
Não simular dados oficiais inexistentes.

## 14. COMPARTILHAMENTO

Criar compartilhamento de ocorrências por:
- WhatsApp.
- Telegram.
- Redes sociais.
- Link direto.
- Copiar texto.
- Download de imagem.

Gerar cartões visuais contendo:
- Logo CaiuAI.
- Serviço afetado.
- Município e bairro.
- Situação.
- Horário.
- Previsão de retorno.
- Fonte.
- Link público.

Aplicar a identidade visual atual.

Não incluir informações pessoais, tokens ou dados privados.

## 15. PÁGINAS PÚBLICAS E SEO

Criar páginas públicas indexáveis por município e bairro.

Exemplos:
- /irati
- /curitiba
- /irati/village-solaris
- /energia/irati
- /agua/irati
- /internet/irati

Implementar:
- URLs amigáveis.
- HTML renderizado no servidor quando necessário.
- Metadados dinâmicos.
- Open Graph.
- Sitemap automático.
- Robots.txt.
- Dados estruturados apropriados.
- Canonical URLs.
- Compartilhamento com prévia.
- Breadcrumbs.
- Conteúdo relevante por localidade.

Evitar páginas duplicadas, vazias ou com dados artificiais.

Não indexar locais privados, inscrições ou páginas administrativas.

## 16. RANKING DE ESTABILIDADE

Criar comparativos de bairros e municípios.

Indicadores:
- Interrupções por período.
- Duração média.
- Disponibilidade estimada.
- Tempo médio de recuperação.
- Evolução mensal.

Separar energia, água e internet.

Publicar a metodologia, exigir cobertura mínima e sinalizar
amostras insuficientes.

Evitar rankings enganosos baseados somente no volume de usuários.

## 17. PAINEL ADMINISTRATIVO

Criar /admin protegido com autenticação segura e segundo fator.

Dashboard:
- Usuários e dispositivos ativos.
- Locais monitorados.
- Inscrições por canal.
- Mensagens enviadas.
- Falhas de entrega.
- Filas pendentes.
- Ocorrências abertas.
- Relatos comunitários.
- Disponibilidade das fontes.
- Tempo de resposta das APIs.
- Saúde dos containers.
- Estatísticas de utilização.

Gerenciamento:
- Moderação de relatos.
- Inscrições.
- Configurações.
- Templates de notificações.
- Provedores.
- Logs de erros.
- Auditoria.
- Status dos backups.
- Reprocessamento controlado de falhas.

Mascarar dados pessoais.
Aplicar controle de acesso por função.
Registrar operações administrativas sensíveis.

## 18. DESIGN E EXPERIÊNCIA DO USUÁRIO

Preservar a identidade visual do CaiuAI.

Manter:
- Logo atual.
- Paleta azul.
- Estética moderna e minimalista.
- Cantos arredondados.
- Tipografia consistente.
- Tema claro, escuro e automático existente.

Aprimorar:
- Responsividade.
- Navegação mobile.
- Hierarquia visual.
- Skeleton loading.
- Estados vazios.
- Feedback de ações.
- Acessibilidade por teclado.
- Contraste.
- Microinterações discretas.
- Legibilidade dos gráficos.
- Layout das mensagens e e-mails.

Garantir UTF-8 em toda a aplicação.

Seguir WCAG 2.2 AA e respeitar preferências de movimento reduzido.

Não sobrecarregar a página inicial.
A consulta por endereço deve continuar sendo a ação principal.

## 19. SEGURANÇA E PRIVACIDADE

Implementar:
- Validação de entrada.
- Rate limiting.
- Proteção contra abuso.
- Proteção CSRF.
- Proteção XSS.
- Cookies seguros.
- Tokens de uso único.
- Expiração de sessões.
- Consultas parametrizadas.
- Gerenciamento seguro de segredos.
- Auditoria.
- Exclusão e exportação de dados pessoais.
- Política de retenção.
- Política de privacidade.
- Termos de uso.
- Gestão de consentimento.

Considerar os requisitos da LGPD e indicar pontos que necessitem
de revisão jurídica.

Nunca expor credenciais ou dados pessoais em logs, respostas
públicas, repositórios ou artefatos de build.

## 20. PERFORMANCE E OBSERVABILIDADE

Implementar:
- Logs estruturados.
- Health checks.
- Métricas de disponibilidade.
- Monitoramento de filas.
- Monitoramento das integrações.
- Alertas administrativos.
- Cache com expiração.
- Compressão.
- Lazy loading.
- Code splitting.
- Otimização dos mapas.
- Índices no banco de dados.
- Limites de concorrência.
- Tratamento de falhas externas.

Metas:
- Lighthouse Performance acima de 90 nas páginas principais.
- Lighthouse Accessibility acima de 95.
- LCP até 2,5 segundos.
- CLS até 0,1.
- INP até 200 ms.
- Respostas de APIs internas em cache abaixo de 300 ms no p95.

Medir os resultados reais e documentar desvios.

## 21. TESTES E2E

Utilizar Playwright para testes automatizados de navegador.

Cobrir:
- Busca por rua.
- Busca por bairro.
- Municípios homônimos.
- Geolocalização.
- Consulta de energia e água.
- Consulta de internet.
- Mapas.
- Cadastro de notificações.
- Confirmação.
- Cancelamento.
- Pausa individual.
- Reativação.
- Exclusão.
- Cópia de configurações.
- Horário silencioso.
- Alertas programados.
- Alteração de previsão.
- Normalização.
- Notificações duplicadas.
- Falhas de fornecedores.
- Indisponibilidade das APIs.
- Web Push.
- PWA.
- Sincronização entre dispositivos.
- Comunidade.
- Administração.
- Migração e restauração de dados.

Validar em:
- Chromium.
- Firefox.
- WebKit.
- Desktop.
- Tablet.
- Celular.
- Tema claro e escuro.

Implementar testes unitários, integração, contratos, regressão,
acessibilidade e carga controlada em homologação.

Exigir 100% de aprovação dos testes dos fluxos críticos.

Usar dados simulados nos testes automatizados.
Não disparar mensagens reais para usuários durante os testes.

## 22. INFRAESTRUTURA E DEPLOY

Utilizar a infraestrutura atual do homelab.

Priorizar tecnologias gratuitas e open source.
Não contratar serviços pagos sem autorização.

Implementar:
- Ambiente de homologação isolado.
- Docker Compose organizado.
- PostgreSQL persistente.
- Containers com permissões mínimas.
- Backups automáticos.
- Rotação de logs.
- Monitoramento de recursos.
- CI/CD.
- Versionamento de releases.
- Rollback.
- Verificação de saúde após publicação.

Antes de cada deploy:
1. Validar código e dependências.
2. Executar testes.
3. Executar typecheck.
4. Executar build.
5. Validar migrations.
6. Criar backup.
7. Verificar diferenças entre ambiente local e produção.
8. Publicar somente a versão validada.
9. Conferir a aplicação pública.
10. Executar smoke tests.
11. Reverter se houver regressão crítica.

Nunca substituir o .env de produção pelo local.
Nunca sobrescrever inscrições ou dados reais com dados de teste.
Preservar as redes Docker e o Cloudflare Tunnel existentes.

## 23. ORDEM DE EXECUÇÃO

Organizar o trabalho nas seguintes fases:

FASE 0 — Auditoria completa, documentação e baseline.
FASE 1 — Arquitetura, PostgreSQL, migrations e backups.
FASE 2 — Coleta contínua e armazenamento histórico.
FASE 3 — PWA e Web Push.
FASE 4 — Notificações avançadas e central de notificações.
FASE 5 — Meus locais e sincronização opcional.
FASE 6 — Dashboard e mapa estadual.
FASE 7 — Histórico, previsões e estatísticas.
FASE 8 — Radar comunitário e internet.
FASE 9 — Compartilhamento, páginas públicas e SEO.
FASE 10 — Ranking de estabilidade.
FASE 11 — Painel administrativo.
FASE 12 — Segurança, performance e acessibilidade.
FASE 13 — Validação integrada E2E e publicação final.

Aplicar testes, segurança e observabilidade desde a primeira fase.

Cada fase deve possuir:
- Objetivos.
- Dependências.
- Checklist.
- Critérios de aceite.
- Implementação.
- Testes automatizados.
- Validação visual.
- Documentação.
- Estratégia de rollback.
- Evidências de funcionamento.

## 24. DOCUMENTAÇÃO E CONTINUIDADE

Criar e manter atualizados:

- README.md
- ROADMAP.md
- CHANGELOG.md
- ARCHITECTURE.md
- DEPLOY.md
- SECURITY.md
- TESTING.md
- BACKUP.md
- PROGRESS.md

O PROGRESS.md deve registrar:
- Fase atual.
- Funcionalidades concluídas.
- Funcionalidades pendentes.
- Decisões técnicas.
- Problemas encontrados.
- Testes executados.
- Última publicação.
- Próximo passo.

Garantir que uma nova sessão do Codex consiga retomar o trabalho
exatamente de onde parou.

## 25. REGRAS DE EXECUÇÃO

- Trabalhe de forma autônoma e organizada.
- Analise antes de alterar.
- Preserve o que já funciona.
- Reutilize componentes existentes.
- Não deixe funcionalidades parcialmente implementadas.
- Não crie botões sem funcionamento.
- Não utilize dados fictícios em produção.
- Não deixe TODOs como substitutos da implementação.
- Não declare concluído sem verificar.
- Não faça alterações destrutivas sem autorização.
- Não exponha credenciais.
- Não envie mensagens reais sem autorização.
- Não invente resultados de testes.
- Não esconda limitações técnicas.
- Registre impedimentos e continue as tarefas independentes.
- Evite dependências e complexidade desnecessárias.
- Mantenha compatibilidade com a infraestrutura atual.
- Utilize português brasileiro em toda a interface.
- Faça entregas incrementais e verificáveis.

## 26. DEFINIÇÃO DE CONCLUÍDO

Uma funcionalidade somente será considerada concluída quando:

[ ] Interface implementada.
[ ] Backend implementado.
[ ] Persistência funcionando.
[ ] Integrações funcionando.
[ ] Responsividade validada.
[ ] Tema escuro validado.
[ ] Acessibilidade validada.
[ ] Tratamento de erros implementado.
[ ] Segurança validada.
[ ] Testes automatizados aprovados.
[ ] Fluxo E2E validado.
[ ] Documentação atualizada.
[ ] Deploy realizado quando autorizado.
[ ] Produção verificada.
[ ] Rollback disponível.

Comece pela auditoria completa do projeto e da infraestrutura.

Apresente o planejamento técnico detalhado, identifique o que já
existe, o que precisa ser aprimorado e o que precisa ser criado.

Depois, execute as fases sequencialmente até a conclusão integral
do projeto, mantendo o progresso documentado e informando os
resultados reais de cada etapa.
