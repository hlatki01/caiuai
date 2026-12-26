// Rotas e tarefas periódicas.
import http from "node:http";
import path from "node:path";
import { registrarAcesso } from "./acessos.js";
import * as admin from "./admin.js";
import * as avisos from "./avisos.js";
import { consulta, fecharBanco, migrar, uma } from "./banco.js";
import * as coleta from "./coleta.js";
import * as comunidade from "./comunidade.js";
import * as conta from "./conta.js";
import { acharMunicipio, bairroAproximado, buscarLocais, buscarMunicipios, geocodificarEsri, localizacao, normalizarPontos } from "./enderecos.js";
import { emailConfigurado, publicUrl, whatsappConfigurado } from "./envio.js";
import { historico } from "./estatisticas.js";
import { controle, excedeuLimite, ipDe, lerCorpoJson, noTunel, responder, responderJson, servirArquivo } from "./http.js";
import { importarJson } from "./importar.js";
import * as inscricoes from "./inscricoes.js";
import { dadosDaCidade, mapaDoSite, ranking, robots, servirPagina } from "./paginas.js";
import { mapaDoEstado, painel } from "./painel.js";
import { responderHtml } from "./telas.js";
import { registrar, repetir } from "./util.js";

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.CAIUAI_HOST || "127.0.0.1";

/** Rodando no PC com o endereço público no .env, os links das mensagens apontariam para outro servidor. */
const cadastroNoSitePublico = () => HOST === "127.0.0.1" && publicUrl() === "https://caiuai.guilhermeh.me";

const ok = corpo => ({ status: 200, corpo });
const invalido = erro => ({ status: 400, erro });
const semMunicipio = invalido("Escolha um município do Paraná.");
const semBusca = { status: 502, erro: "O serviço de busca de endereços não respondeu. Tente novamente em instantes." };

/* ---------------------------------- Rotas --------------------------------- */

/** Lê o endereço da consulta, geocodificando se vier só o texto. */
async function lerEndereco(q) {
  const municipio = acharMunicipio(q.get("municipio") || "");
  if (!municipio) return semMunicipio;
  const pontos = normalizarPontos(q.get("pts") || "");
  let rua = (q.get("rua") || "").slice(0, 120) || null;
  const bairro = (q.get("bairro") || "").trim().slice(0, 80) || null;
  if (pontos.length) {
    if (!bairro) await comunidade.lembrarRua(municipio, rua, pontos, false);
    return { municipio, pontos, rua, bairro };
  }
  const texto = (q.get("texto") || "").slice(0, 180).trim();
  if (!texto) return invalido("Informe a rua ou sua localização.");
  let geo;
  try {
    geo = await geocodificarEsri(texto, q.get("magicKey") || null, municipio);
  } catch {
    return semBusca;
  }
  if (!geo) return { status: 404, erro: `Não encontrei essa rua em ${municipio.nome}. Confira o nome ou use o botão "Usar minha localização".` };
  rua ||= geo.rua;
  if (!bairro) await comunidade.lembrarRua(municipio, rua, geo.pontos, true);
  return { municipio, pontos: geo.pontos, rua, bairro };
}

const PERIODOS = { "24h": 1, "7d": 7, "30d": 30, "90d": 90, "12m": 365 };
function lerPeriodo(q) {
  const agora = Date.now();
  if (q.get("de")) {
    // Datas escolhidas no calendário, no horário de Brasília.
    const de = Date.parse(`${q.get("de")}T00:00:00-03:00`);
    const ate = Math.min(agora, Date.parse(`${q.get("ate")}T23:59:59-03:00`));
    return de < ate && ate - de <= 366 * 86400000 ? [de, ate] : null;
  }
  const dias = PERIODOS[q.get("periodo") || "30d"];
  return dias ? [agora - dias * 86400000, agora] : null;
}

const rotas = {
  "GET /api/municipios": ({ q }) => ok({ municipios: buscarMunicipios(q.get("q")) }),
  "GET /api/locais": async ({ q }) => ok(await buscarLocais((q.get("q") || "").trim().slice(0, 90))),
  "GET /api/localizacao": async ({ q }) => {
    const [lat, lon] = [Number(q.get("lat") || NaN), Number(q.get("lon") || NaN)];
    return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? ok(await localizacao(lat, lon)) : invalido("Coordenadas inválidas.");
  },
  "GET /api/situacao": async ({ q }) => {
    const e = await lerEndereco(q);
    return e.erro ? e : ok({ rua: e.rua, ...await coleta.situacao(e.municipio, e.pontos, e.bairro) });
  },
  "GET /api/historico": async ({ q }) => {
    const servico = q.get("servico") === "agua" ? "agua" : "energia";
    const periodo = lerPeriodo(q);
    if (!periodo) return invalido("Período inválido.");
    const e = await lerEndereco(q);
    if (e.erro) return e;
    const bairro = e.bairro || bairroAproximado(e.municipio, e.pontos);
    return ok(await historico(servico, { municipio: e.municipio.nome, pontos: e.pontos, bairro }, ...periodo));
  },
  "GET /api/ocorrencia": async ({ q }) => {
    const id = Number(q.get("id"));
    const o = Number.isSafeInteger(id) && await uma(`select id, servico, municipio, bairro, inicio, previsao, equipe, programada, situacao, motivo,
      consumidores, consumidores_max, vista_em, vista_ultima, fim, fim_impreciso from ocorrencias where id = $1`, [id]);
    if (!o) return { status: 404, erro: "Ocorrência não encontrada." };
    return ok({ ...o, eventos: await consulta("select em, tipo, de, para from ocorrencia_eventos where ocorrencia_id = $1 order by em, id", [id]) });
  },

  "GET /api/painel": async () => ok(await painel()),
  "GET /api/mapa-estado": async () => ok(await mapaDoEstado()),
  "GET /api/cidade": async ({ q }) => {
    const d = await dadosDaCidade(q.get("cidade") || "", q.get("bairro"));
    return d ? ok(d) : { status: 404, erro: "Cidade ou bairro não encontrado no Paraná." };
  },
  "GET /api/ranking": async ({ q }) => ok(await ranking(q.get("dias"))),
  "GET /api/mapa": async ({ q }) => {
    const m = acharMunicipio(q.get("municipio"));
    return m ? ok(await comunidade.mapaMunicipio(m)) : invalido("Município inválido.");
  },
  "GET /api/comunidade": async ({ q }) => {
    const local = comunidade.normalizarLocal({ tipoLocal: q.get("tipoLocal"), municipio: q.get("municipio"), nome: q.get("nome") });
    if (!local) return invalido("Informe um município do Paraná e a rua ou o bairro.");
    return ok(await comunidade.comunidadeDoLocal(local, comunidade.normalizarDispositivo(q.get("dispositivo"))));
  },
  "POST /api/comunidade/relato": ({ dados, req }) => comunidade.registrarRelato(dados, ipDe(req)),
  "POST /api/comunidade/voto": ({ dados }) => comunidade.votarRelato(dados),
  "POST /api/comunidade/sintoma": ({ dados }) => comunidade.votarSintoma(dados),
  "POST /api/acesso": async ({ dados, req }) => { await registrarAcesso(req, dados); return ok({ ok: true }); },
  "GET /api/operadoras": async () => ok({ operadoras: await comunidade.operadoras() }),
  "POST /api/operadoras": ({ dados }) => comunidade.sugerirOperadora(dados.nome),

  "GET /api/inscricoes/config": async () => {
    const push = await inscricoes.chavePublicaPush();
    return ok(cadastroNoSitePublico() ? { emailConfigurado: false, whatsappConfigurado: false, push, sitePublico: publicUrl() }
      : { emailConfigurado: emailConfigurado(), whatsappConfigurado: whatsappConfigurado(), push });
  },
  "POST /api/inscricoes": async ({ dados, dono }) =>
    cadastroNoSitePublico() ? { status: 409, erro: "Solicite os avisos diretamente em caiuai.guilhermeh.me." } : inscricoes.criarInscricao(dados, dono()),
  "GET /api/inscricoes/meus": async ({ dono }) => ok({ canais: await inscricoes.meusAvisos(dono()) }),
  "POST /api/inscricoes/meus": async ({ dados, dono }) => {
    if (dados.acao === "copiar") return inscricoes.copiarAvisos(dados, dono());
    if (dados.acao === "testar") {
      const m = acharMunicipio(dados.municipio || "");
      const canal = Object.entries(inscricoes.NOMES_CANAIS).find(([, nome]) => nome === dados.canal)?.[0];
      if (!m || !canal) return invalido("Local inválido.");
      const novos = await avisos.enviarTeste(dono(), dados, inscricoes.chaveDaRua(m.nome, dados.tipoLocal === "bairro" ? "bairro" : "rua", dados.nome), canal);
      if (novos === null) return { status: 404, erro: "Confirme este canal antes de testar." };
      if (!novos) return { status: 429, erro: "Aguarde dois minutos entre um teste e outro." };
      avisos.processarFila().catch(() => {});
      return ok({ ok: true });
    }
    const r = await inscricoes.alterarAvisos(dados, dono());
    return r ? ok(r) : invalido("Pedido inválido.");
  },

  "POST /api/push/assinar": ({ dados, dono }) => inscricoes.assinarPush(dados, dono()),
  "POST /api/push/renovar": async ({ dados }) => ok({ ok: await inscricoes.renovarPush(dados) }),
  "POST /api/push/recebido": async ({ dados }) => {
    if (/^[0-9a-f-]{36}$/.test(dados.codigo || "")) await avisos.confirmarEntrega(dados.codigo);
    return ok({ ok: true });
  },
  "GET /api/avisos": async ({ q, dono }) => ok(await avisos.central(dono(), {
    servico: ["energia", "agua", "internet"].includes(q.get("servico")) ? q.get("servico") : null,
    dias: [1, 7, 30, 90].includes(Number(q.get("dias"))) ? Number(q.get("dias")) : 30,
  })),
  "POST /api/avisos/lidas": async ({ dados, dono }) => {
    const ids = dados.ids === undefined ? null : Array.isArray(dados.ids) && dados.ids.length <= 300 && dados.ids.every(Number.isSafeInteger) ? dados.ids : undefined;
    if (ids === undefined) return invalido("Pedido inválido.");
    await avisos.marcarLidas(dono(), ids);
    return ok({ ok: true });
  },

  "POST /api/conta/entrar": ({ dados }) => (cadastroNoSitePublico() ? { status: 409, erro: "Entre diretamente em caiuai.guilhermeh.me." } : conta.pedirLink(dados)),
  "POST /api/conta/sair": async ({ req, res }) => {
    await conta.sair(req, res);
    return ok({ ok: true });
  },
  "GET /api/conta": async ({ sessao }) => ok({ conta: sessao && { email: sessao.email, locais: sessao.locais, revisao: sessao.revisao } }),
  "POST /api/conta/locais": async ({ dados, sessao }) => (sessao ? conta.gravarLocais(sessao, dados) : { status: 401, erro: "Entre novamente para sincronizar." }),
  "POST /api/meus-dados/exportar": async ({ dados, dono, sessao }) => ok(await conta.exportar(dono(), sessao, comunidade.normalizarDispositivo(dados.dispositivo))),
  "POST /api/meus-dados/excluir": async ({ dados, dono, sessao, req, res }) => {
    await conta.excluir(dono(), sessao, comunidade.normalizarDispositivo(dados.dispositivo));
    await conta.sair(req, res);
    return ok({ ok: true });
  },

  "GET /api/saude": async () => {
    const fontes = await consulta("select fonte, ultima_ok, ultima_tentativa, falhas_seguidas from fontes");
    return ok({ ok: true, energiaAtual: coleta.energiaAtual(), fontes });
  },
};

async function linkDaMensagem(req, res, url, confirmar) {
  const s = await inscricoes.inscricaoPeloLink(url.searchParams.get("token"), confirmar);
  if (!s) return responderHtml(res, "invalido");
  if (req.method === "GET") return responderHtml(res, confirmar ? "confirmar" : "cancelar", s);
  if (!confirmar) {
    await inscricoes.cancelarInscricao(s.id);
    return responderHtml(res, "cancelado", s);
  }
  return responderHtml(res, ...(await inscricoes.confirmarInscricao(s.id, chavesDe(req, res, await conta.sessao(req))) ? ["ativo", s] : ["invalido"]));
}

/** Link de acesso à conta. Como nos avisos, o GET só mostra o botão: leitores de e-mail abrem links sozinhos. */
async function linkDaConta(req, res, url) {
  const token = url.searchParams.get("token");
  if (req.method === "GET") return responderHtml(res, await conta.linkValido(token) ? "entrar" : "invalido");
  if (!await conta.entrar(token, controle(req, res), res)) return responderHtml(res, "invalido");
  res.writeHead(303, { Location: "/?conta=ok#notificacoes", "Cache-Control": "no-store" });
  return res.end();
}

/** Quem está pedindo: a chave do navegador e, com sessão, a da conta. */
const chavesDe = (req, res, sessao) => [controle(req, res), ...(sessao ? [conta.chaveDaConta(sessao.id)] : [])];

/* --------------------------------- Servidor ------------------------------- */

/** Limites por minuto; pedidos que disparam mensagens têm um limite próprio e mais longo. */
function limitado(req, rota) {
  if (req.method === "POST" && ["/api/inscricoes", "/api/conta/entrar"].includes(rota)) return excedeuLimite(req, "cadastro", 5, 900);
  if (req.method === "POST" && rota === "/api/admin/entrar") return excedeuLimite(req, "admin", 10, 900);
  return req.method === "POST" ? excedeuLimite(req, "post", 60, 60) : excedeuLimite(req, "get", 240, 60);
}

const COM_SESSAO = /^\/api\/(conta|inscricoes|push|avisos|meus-dados)(\/|$)/;

async function atender(req, res) {
  const url = new URL(req.url, "http://localhost");
  const rota = url.pathname;
  if (noTunel()) {
    if (req.headers["x-forwarded-proto"] === "http") {
      res.writeHead(308, { Location: publicUrl() + rota + url.search, "Cache-Control": "no-store" });
      return res.end();
    }
    res.setHeader("Strict-Transport-Security", "max-age=31536000");
  }
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "DENY");

  if (!rota.startsWith("/api/")) {
    if (!["GET", "HEAD"].includes(req.method)) return responderJson(req, res, 405, { erro: "Método não permitido." });
    if (rota === "/robots.txt") return responder(req, res, 200, "text/plain; charset=utf-8", robots());
    if (rota === "/sitemap.xml") return responder(req, res, 200, "application/xml; charset=utf-8", await mapaDoSite());
    if (!path.extname(rota) || rota === "/index.html") return servirPagina(req, res, rota === "/index.html" ? "/" : rota);
    return servirArquivo(req, res, decodeURIComponent(rota).slice(1));
  }

  if (noTunel() && limitado(req, rota)) return responderJson(req, res, 429, { erro: "Muitas solicitações. Aguarde e tente novamente." });
  if (req.method === "POST") {
    const outra = noTunel() && req.headers.origin !== undefined && req.headers.origin !== publicUrl();
    if (outra || req.headers["sec-fetch-site"] === "cross-site") return responderJson(req, res, 403, { erro: "Origem inválida." });
  }
  if (["GET", "POST"].includes(req.method) && ["/api/inscricoes/confirmar", "/api/inscricoes/cancelar"].includes(rota)) {
    return linkDaMensagem(req, res, url, rota.endsWith("/confirmar"));
  }
  if (["GET", "POST"].includes(req.method) && rota === "/api/conta/confirmar") return linkDaConta(req, res, url);
  const doAdmin = rota.startsWith("/api/admin/") && ["GET", "POST"].includes(req.method);
  const tratar = doAdmin ? c => admin.atender({ metodo: req.method, rota, ...c }) : rotas[`${req.method} ${rota}`];
  if (!tratar) return responderJson(req, res, 404, { erro: "Rota não encontrada." });
  let dados;
  if (req.method === "POST") {
    if (req.headers["content-type"]?.split(";")[0] !== "application/json") return responderJson(req, res, 415, { erro: "Envie os dados em JSON." });
    try {
      // Só a lista de locais da conta passa de poucos campos.
      dados = await lerCorpoJson(req, rota === "/api/conta/locais" ? 131072 : undefined);
    } catch {
      return responderJson(req, res, 400, { erro: "Dados inválidos." });
    }
  }
  const sessao = COM_SESSAO.test(rota) ? await conta.sessao(req) : null;
  const r = await tratar({ q: url.searchParams, dados, req, res, sessao, dono: () => chavesDe(req, res, sessao) });
  return responderJson(req, res, r.status, r.erro ? { erro: r.erro } : r.corpo);
}

export const servidor = http.createServer((req, res) => {
  atender(req, res).catch(erro => {
    registrar("erro", "rota_falhou", { rota: req.url.split("?")[0], metodo: req.method, erro: erro.message, pilha: erro.stack?.split("\n")[1]?.trim() });
    if (res.headersSent) return res.destroy();
    return responderJson(req, res, 500, { erro: "Erro interno. Tente novamente." });
  });
});

/* ---------------------------------- Tarefas ------------------------------- */

export async function cicloEnergia() {
  if (!await coleta.coletarEnergia()) return;
  await avisos.avaliar("energia");
  await avisos.processarFila();
}
export async function cicloAgua() {
  const lidos = await coleta.coletarAgua();
  if (!lidos.size) return;
  await avisos.avaliar("agua", lidos);
  await avisos.processarFila();
}

/** Prazo de cada dado. O histórico oficial não tem dados pessoais e fica. */
export async function limpar() {
  await consulta("delete from inscricoes where expira <= now()");
  await consulta("delete from conta_links where expira <= now()");
  await consulta("delete from conta_sessoes where expira <= now()");
  await consulta("delete from admin_sessoes where expira <= now()");
  await consulta("delete from acessos where em < now() - interval '1 year'");
  await consulta("delete from auditoria where em < now() - interval '1 year'");
  await consulta("delete from avisos where criado_em < now() - interval '90 days'");
  await consulta("update relato_confirmacoes set origem = null where origem is not null and em < now() - interval '7 days'");
  await consulta("delete from push_assinaturas p where criada_em < now() - interval '1 day' and not exists (select 1 from inscricoes i where i.canal = 'push' and i.destino = p.endpoint)");
}

export async function preparar() {
  await migrar();
  await importarJson();
  await coleta.iniciarEstado();
}

let parar = [];
export async function iniciar() {
  await preparar();
  parar = [
    repetir("energia", coleta.INTERVALO_ENERGIA, cicloEnergia),
    repetir("agua", coleta.INTERVALO_AGUA, cicloAgua),
    repetir("fila", 5000, avisos.processarFila),
    repetir("radar", 5 * 60000, comunidade.atualizarRadar),
    repetir("resumos", 10 * 60000, avisos.gerarResumos),
    repetir("limpeza", 6 * 3600000, limpar),
    repetir("bairros_postais", 24 * 3600000, comunidade.atualizarReferenciasAntigas),
  ];
  await new Promise(pronto => servidor.listen(PORT, HOST, pronto));
  registrar("info", "servidor_no_ar", { endereco: `http://${HOST}:${PORT}`, email: emailConfigurado(), whatsapp: whatsappConfigurado() });
}

/** Termina o envio em curso antes de sair, para não deixar mensagem em estado desconhecido. */
export async function encerrar() {
  for (const p of parar) p();
  servidor.close();
  servidor.closeIdleConnections();
  await Promise.race([avisos.processarFila(), new Promise(r => setTimeout(r, 8000))]);
  await fecharBanco();
}
