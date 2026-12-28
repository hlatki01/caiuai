# CaiuAI

Monitor de interrupções de energia, água e internet no Paraná, por rua ou bairro, com histórico e aviso por e-mail, WhatsApp e notificação.

**No ar:** https://caiuai.guilhermeh.me · [![Testes](https://github.com/hlatki01/caiuai/actions/workflows/testes.yml/badge.svg)](https://github.com/hlatki01/caiuai/actions/workflows/testes.yml)

![Mapa do Paraná com as interrupções em andamento](docs/mapa.jpg)

## O problema

Quando a luz ou a água acaba, a pessoa precisa saber três coisas: se é só na casa dela, desde quando e se há previsão de volta. Hoje isso é difícil:

- **Cada serviço tem a sua fonte.** A Copel publica uma lista do estado, a Sanepar responde por área, sete cidades são de outras empresas de energia e as operadoras de internet só informam manutenções e quedas grandes, em outro portal.
- **As fontes só mostram o agora.** Encerrada a interrupção, o registro some, e o morador não tem como mostrar que a rua dele vive sem luz.
- **Ninguém avisa.** É preciso lembrar de consultar, muitas vezes sem energia e com pouca bateria.

## O que o CaiuAI faz

- **Consulta** por rua, bairro ou localização, juntando Copel, Cocel, Sanepar e relatos de moradores.
- **Avisa** quando cai, quando a previsão muda e quando volta, com horário silencioso, pausa e escolha de eventos por local.
- **Guarda o histórico** do endereço e mostra mapa do estado, página por cidade e bairro e ranking de municípios.
- **Funciona sem conta** e, instalado no celular, mostra a última consulta mesmo sem conexão.

![Página inicial com a busca e os números do estado](docs/inicio.jpg)

## Como funciona

```mermaid
flowchart TB
  Copel -->|a cada 2 min| Coleta
  Cocel -->|a cada 2 min| Coleta
  Sanepar -->|por cidade, volta em 30 min| Coleta
  Coleta --> PG[(PostgreSQL<br/>histórico e fila)]
  Moradores -->|relatos| PG
  PG --> Site[Site e PWA]
  PG --> Avisos[E-mail, WhatsApp<br/>e Web Push]
```

| Parte | Tecnologia |
|---|---|
| Interface | React 19, TypeScript, Vite, Tailwind 4, Leaflet, service worker |
| Servidor | Node 24 sem framework, três dependências em produção |
| Dados | PostgreSQL 17, com migrações reversíveis e a fila no próprio banco |
| Testes | `node:test`, Playwright em cinco perfis de navegador, axe (WCAG 2.2 AA) |
| Operação | Docker Compose, Cloudflare Tunnel, cópia diária fora do servidor, reversão automática |

Decisões que moldaram o código:

- **Fonte fora do ar é "sem dados", nunca "normal".** Uma lista que zera de repente é tratada como falha de leitura.
- **Ocorrência não encerra na primeira ausência.** A Copel tira e devolve o mesmo registro. São precisas duas leituras sem ele e 15 minutos.
- **Aviso não se repete.** Cada evento tem chave única por inscrição, e um envio de resultado incerto não é refeito.
- **Estatística só conta o tempo monitorado.** Lacunas de leitura ficam registradas e não viram "sem interrupção".
- **Privacidade por padrão.** A rua consultada não aparece em página pública, e a contagem de visitas não usa cookie nem guarda IP.

## Limites atuais

- **Água:** em 55 cidades ela não é da Sanepar. Aparecem como "sem dados". A lista vem do SINISA (ano de 2023) e pode ter mudado.
- **Energia:** em Guarapuava, Rio Negro, Coronel Vivida, Jacarezinho, Ribeirão Claro e Barra do Jacaré, a maioria é de outra empresa, que ainda não lemos. Elas aparecem como "sem dados". Em outras 37, uma parte dos moradores é de outra empresa ou de cooperativa rural, e o site avisa.
- **Campo Largo:** a Cocel informa só o bairro. Sem o nome do bairro, não dá para dizer se a rua foi atingida.
- **Internet:** depende só de relatos. Os termos do portal da ESAQ não permitem copiar os dados, então o site só leva até ele.
- **Histórico:** começou em 26/12/2026. O ranking exige 7 dias de coleta.

## Planos

**Próximos**
- Validar as notificações em iPhone e em Android físico.
- Revisão jurídica da privacidade e dos termos.
- Publicar o ranking de municípios quando completar 7 dias de coleta.

**Em estudo**
- Exportar o histórico do endereço, para o morador anexar a uma reclamação.
- API pública com os dados históricos de interrupções.
- Ler as outras empresas de energia que atendem o Paraná.
- Outros estados.

## Rodar

Exige Node 24 e Docker. Este modo lê a Copel, a Cocel e a Sanepar de verdade, simula todos os envios e apaga os dados ao parar:

```bash
npm ci
npm run build
npm run homologacao    # http://localhost:3100
```

Para desenvolver, com a interface em `:5173` e a API em `:3000`:

```bash
cp .env.example .env
docker compose -f homologacao/compose.teste.yaml up -d --wait
npm start              # em um terminal
npm run dev            # em outro
```

Testes: `npm test` e `npm run test:e2e`.

## Documentação

[Arquitetura](ARCHITECTURE.md) · [Testes](TESTING.md) · [Publicação](DEPLOY.md) · [Cópias](BACKUP.md) · [Segurança](SECURITY.md) · [Mudanças](CHANGELOG.md) · [Progresso](PROGRESS.md)

Projeto independente, sem vínculo com Copel, Sanepar ou operadoras. Criado por [Luis Guilherme Hlatki](https://guilhermeh.me).
