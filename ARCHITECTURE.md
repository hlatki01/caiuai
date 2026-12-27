# Arquitetura

- **Interface** (`src/`): React, Vite e Tailwind. `App.tsx` escolhe a página pelo endereço (`lib/rota.ts`). Mapa, ranking, textos e administração carregam sob demanda.
- **Aplicativo:** `modelos/sw.js` vira o service worker no build. Guarda a interface e só leituras públicas; avisos, conta e administração nunca ficam no aparelho.
- **Servidor** (`servidor/`): Node sem framework. `app.js` tem as rotas e as tarefas periódicas.
- **Banco:** PostgreSQL 17, também usado como fila (`for update skip locked`). As migrações de `migracoes/` rodam sozinhas ao iniciar.

| Módulo | Cuida de |
|---|---|
| `fontes.js`, `coleta.js` | ler Copel, Cocel e Sanepar e transformar as leituras em ocorrências com histórico |
| `distribuidoras.js`, `malha.js` | empresa principal de cada cidade, outras que atendem uma parte, cidades sem a Sanepar, limites dos municípios e contas de área |
| `estatisticas.js`, `painel.js`, `paginas.js` | histórico do endereço, painel e mapa do estado, páginas públicas, ranking e SEO |
| `avisos.js`, `envio.js` | decidir, enfileirar e entregar por e-mail, WhatsApp e Web Push |
| `inscricoes.js`, `conta.js` | canais, preferências, conta opcional, exportação e exclusão de dados |
| `comunidade.js` | relatos, operadoras, antispam e radar |
| `acessos.js` | contar visitas sem dados pessoais e resumir para a administração |
| `envios.js` | números dos avisos enviados, para a administração |
| `admin.js` | administração: papéis, moderação, reenvio, configurações e registro |

## Regras que não podem quebrar
- Fonte fora do ar é "sem dados", nunca "normal". Lista da Copel que zera de uma vez é tratada como falha.
- Uma ocorrência só encerra depois de faltar em duas leituras boas seguidas e, na energia, por 15 minutos: a Copel tira e devolve a mesma ocorrência. Se voltar em até 2 horas, é a mesma, e não uma nova. As telas mostram só o que está na lista agora.
- Estatística só conta o tempo realmente lido (tabela `cobertura`). O ranking exige 7 dias e 80% do período.
- A primeira leitura de um local só guarda a referência, sem avisar. Envio de resultado incerto não é repetido.
- O nome da rua de quem consulta não aparece em mapa, cartão ou página pública, nem vai para a Sanepar. O ponto da água no mapa é o centro da área publicada por ela.
- Cidade em que a maioria é de outra empresa sem leitura é "sem dados", e fica fora do ranking.

## Fontes
- **Copel:** uma resposta cobre o estado. Leitura a cada 2 minutos. A maioria vem sem previsão de retorno.
- **Cocel:** Campo Largo e divisas, a cada 2 minutos, só por bairro. Ocorrência com 0 consumidores é ignorada, e painel parado há 2 horas vale como falha.
- **Sanepar:** uma consulta por cidade, com a área de cada parada, em páginas de 20 registros. A volta completa leva 30 minutos; cidade com aviso ativo ou parada aberta é lida a cada 10, e a que alguém abre, na hora (a resposta vale 5 minutos). Se ela recusar (403 ou 429), o rodízio para por uma hora.
- **Internet:** nenhuma operadora publica dados abertos. Só relatos.
- **População do ranking:** Censo 2022 do IBGE (tabela 4714). **Malha do mapa:** IBGE; `servidor/malha_ibge.json` é a versão mais precisa, para as contas de área. **Fundo:** OpenStreetMap; `public/fundo` guarda cópias em cinza das 20 imagens do zoom 6.

## Identidade
Um cookie aleatório identifica o navegador e o servidor guarda só o hash. A conta é opcional, por link no e-mail, e serve para levar locais e canais confirmados a outros aparelhos.
