import { transporteSMTP, evolution } from "./provedores.js";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
try {
  process.loadEnvFile?.(path.join(__dirname, ".env"));
} catch (_) {
  // .env é opcional
}

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.CAIUAI_HOST || "127.0.0.1";
const DIST_DIR = path.join(__dirname, "dist");
const DATA_DIR = path.join(__dirname, "data");

const UA_NOOS = "LuzAguaPR/2.0 (consulta cidada; Parana)";
const UA_NAVEGADOR =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

const COPEL_URL = "https://cdn.copel.com/aneel-informacoes/api/portal/mapa_poligonos_data";
const SANEPAR_URL = "https://server.sanepar.com.br/server/rest/services/Agua/manobras_site/MapServer/0/query";
const SANEPAR_REFERER = "https://portal.sanepar.com.br/paradasprogramadas/";
const PHOTON_REVERSE = "https://photon.komoot.io/reverse";
const ESRI_BASE = "https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer";
const ESRI_EXTENT_PR = "-54.7,-26.8,-48.0,-22.4";
const ESRI_LOCAL_PR = "-51.0,-24.5";
const TIPO_LOGRADOURO =
  /^(rua|avenida|av\.?|travessa|alameda|rodovia|estrada|praça|praca|largo|via|linha|servidão|servidao|beco|passagem|acesso|contorno|ramal|colônia|colonia|núcleo|nucleo)\b/i;

const SITUACAO_AGUA = {
  1: "Manutenção prevista",
  2: "Manutenção em execução",
  3: "Abastecimento em normalização",
  4: "Abastecimento normalizado",
};

/* ------------------------------- Base local ------------------------------ */

function normalizar(texto) {
  return String(texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]+/g, " ")
    .trim()
    .toUpperCase();
}

function compacto(texto) {
  return normalizar(texto).replace(/ /g, "");
}

const MUNICIPIOS_BRUTO = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "municipios_pr.json"), "utf8"));
const MUNICIPIOS = MUNICIPIOS_BRUTO.map((m) => ({
  nome: m.n,
  norm: normalizar(m.n),
  compacto: compacto(m.n),
  lat: m.lat,
  lon: m.lon,
  pop: m.pop || 0,
  bairros: (m.b || []).map(([bairro, lat, lon]) => ({ bairro, lat, lon })),
}));
const MUNICIPIOS_POR_NOME = new Map(MUNICIPIOS.map((m) => [m.norm, m]));

function acharMunicipio(nome) {
  if (!nome) return null;
  const n = normalizar(nome);
  return MUNICIPIOS_POR_NOME.get(n) || MUNICIPIOS.find((m) => m.compacto === compacto(nome)) || null;
}

function distanciaMetros(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const rad = (g) => (g * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** Corrige nomes de bairro inconsistentes da base da Copel (ex.: "JUVEVE0521", "INVALIDO INATIVO"). */
function limparBairro(nome) {
  const texto = String(nome || "").trim();
  if (!texto || /INVALID|INATIVO|TESTE|SEM ?BAIRRO/i.test(texto)) return "Bairro não informado";
  const limpo = texto.replace(/\d{3,}$/, "").trim();
  return limpo || "Bairro não informado";
}

function bairroAproximado(municipio, pontos) {
  let melhor = null;
  let menor = Infinity;
  for (const b of municipio.bairros) {
    for (const [lat, lon] of pontos) {
      const d = distanciaMetros(lat, lon, b.lat, b.lon);
      if (d < menor) {
        menor = d;
        melhor = b.bairro;
      }
    }
  }
  return melhor;
}

/* --------------------------------- HTTP ---------------------------------- */

async function buscarJson(url, opcoes = {}) {
  const { cabecalhos = {}, timeout = 15000 } = opcoes;
  const resp = await fetch(url, {
    headers: { Accept: "application/json", ...cabecalhos },
    signal: AbortSignal.timeout(timeout),
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return resp.json();
}

function responderJson(res, status, corpo) {
  const texto = JSON.stringify(corpo);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(texto),
  });
  res.end(texto);
}

function escapar(valor) {
  return String(valor).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function responderHtml(res, estado, sub) {
  const canal = sub?.email ? "e-mail" : "WhatsApp";
  const telas = {
    confirmar: ["Confirmar avisos", `Receba por ${canal} avisos de falta de energia ou água e de retorno do serviço.`, "Confirmar avisos"],
    cancelar: ["Cancelar avisos?", `Você deixará de receber avisos por ${canal} para este local.`, "Cancelar avisos"],
    ativo: ["Avisos ativados", `Você receberá as atualizações deste local por ${canal}.`],
    cancelado: ["Avisos cancelados", `Os avisos por ${canal} foram desativados para este local.`],
    invalido: ["Link inválido ou expirado", "Este link pode já ter sido usado. Para receber um novo, consulte o endereço no CaiuAI e solicite os avisos novamente."],
  };
  const [titulo, descricao, botao] = telas[estado];
  const icone = (path) => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
  const pino = icone("M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0");
  const seta = icone("M5 12h14m-6-6 6 6-6 6");
  const endereco = sub ? `<div class="local"><span>${pino}</span><div><small>${sub.tipoLocal === "bairro" ? "Bairro" : "Local"}</small><strong>${escapar(sub.rua)}, ${escapar(sub.municipio)} · PR</strong></div></div>` : "";
  const acao = botao
    ? `<form method="post"><button type="submit">${botao} ${seta}</button></form>
       <a class="voltar" href="/">${estado === "cancelar" ? "Manter avisos" : "Voltar ao CaiuAI"}</a>`
    : `<a class="principal" href="/">${sub ? "Voltar ao CaiuAI" : "Consultar endereço"} ${seta}</a>`;
  const marca = '<a href="/#inicio" class="marca" aria-label="CaiuAI — início"><img src="/logo.svg" width="36" height="36" alt=""><b>caiu<span>ai</span></b></a>';
  const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>${titulo} · CaiuAI</title>
<link rel="icon" href="/logo.svg">
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;background:#f5f7fb;color:#101b30;font:15px/1.55 Inter,system-ui,sans-serif;--panel:white;--line:#dce3ed;--muted:#52627a;--blue:#155dfc}
header,footer{background:var(--panel)}
header{border-bottom:1px solid var(--line)}
.barra{max-width:1152px;margin:auto;display:flex;align-items:center;justify-content:space-between;padding:0 32px;gap:20px}
header .barra{min-height:64px;font-size:14px}
nav,.contatos{display:flex;gap:28px;color:var(--muted)}
.barra a{color:inherit}.barra a:hover{text-decoration:underline}
.barra .marca{display:inline-flex;align-items:center;gap:9px;font-size:20px;letter-spacing:-.9px;text-decoration:none}
.marca span{color:var(--blue)}
.barra .avisos{display:flex;gap:7px;align-items:center;border:1px solid var(--line);border-radius:8px;padding:6px 10px;font-size:13px}
footer{border-top:1px solid var(--line);font-size:12px}
footer .barra{flex-wrap:wrap;padding-block:22px}
footer .marca img{width:32px;height:32px}footer .barra .marca{font-size:15px}
footer .barra small{margin:4px 0 0;color:var(--muted)}
.contatos b{display:block;color:#101b30;font-size:14px}
main{flex:1;display:grid;place-items:center;grid-template-columns:minmax(0,1fr);padding:32px 16px}
article{width:min(100%,460px);overflow:hidden;border-radius:20px;background:var(--panel);box-shadow:0 16px 48px -18px #0d23452b,0 0 0 1px var(--line)}
h1{margin:0;background:linear-gradient(100deg,#0d1a32 15%,#102c54c9 60%,#102c5438),url(/malha.svg) center right/cover,#102c54;color:white;padding:32px 24px;text-align:center;font-size:clamp(23px,5vw,28px);line-height:1.2;letter-spacing:-.9px;font-weight:650}
article p{text-align:center}
section{padding:26px 30px 24px}
p{margin:0 0 22px;color:#495970}
.local{display:flex;align-items:center;gap:13px;padding:15px;background:#f5f8fc;border:1px solid #dce3ed;border-radius:12px;margin-bottom:24px;overflow-wrap:anywhere}
.local span{display:grid;place-items:center;flex:none;width:38px;height:38px;background:#e2edff;color:#165fee;border-radius:10px}
svg{width:18px;height:18px;flex:none}
small{color:#52627a;font-size:12px;display:block;margin-bottom:2px}
strong{font-weight:600;line-height:1.4;display:block}
a{text-decoration:none}
button,.principal{display:flex;align-items:center;justify-content:center;gap:10px;font:inherit;font-weight:600;color:white;background:#155dfc;border:0;width:100%;border-radius:10px;min-height:48px;cursor:pointer}
.cancelar button{background:#be123c}
button:hover,.principal:hover{filter:brightness(.91)}
.voltar{display:block;text-align:center;margin:16px auto 0;padding:3px;color:#465875;font-size:14px;font-weight:500}
.voltar:hover{text-decoration:underline}
:focus-visible{outline:3px solid #60a5fa;outline-offset:3px}
@media(max-width:767px){nav{display:none}.barra{padding-inline:20px}footer .barra{justify-content:center;text-align:center}section{padding:22px 20px}.local{padding:12px}.local span{width:32px;height:32px}}
@media(prefers-color-scheme:dark){
body{background:#0a101d;color:#f1f5f9;--panel:#111c2d;--line:#28364b;--muted:#b9c8db;--blue:#74c2ff}.contatos b{color:#f1f5f9}
.local{background:#19263b;border-color:#30415a}.local span{background:#20395f;color:#8bc2ff}
p,small,.voltar{color:#b9c8db}}
</style></head>
<body class="${estado}">
<header><div class="barra">${marca}
<nav aria-label="Navegação principal"><a href="/#inicio">Consulta</a><a href="/#mapas">Mapas</a><a href="#fontes">Fontes</a></nav>
<a class="avisos" href="/#notificacoes">${icone("M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4")} Meus avisos</a>
</div></header>
<main><article>
<h1>${titulo}</h1>
<section><p>${descricao}</p>${endereco}${acao}</section>
</article></main>
<footer id="fontes"><div class="barra">
<div>${marca}<small>Serviço independente · Paraná</small></div>
<small>Endereços e mapas<br>IBGE, Esri, ViaCEP e OpenStreetMap</small>
<div class="contatos">
<div><a href="https://cdn.copel.com/aneel-informacoes/index.html"><b>Copel ↗</b></a><a href="tel:08005100116">0800 51 00 116</a></div>
<div><a href="https://www.sanepar.com.br/esta-sem-agua"><b>Sanepar ↗</b></a><a href="tel:08002000115">0800 200 0115</a></div>
</div></div></footer></body></html>`;
  res.writeHead(sub ? 200 : 404, {
    // No POST do formulário, preserve a origem sem incluir caminho nem token no Referer.
    "Content-Type": "text/html; charset=utf-8", "Referrer-Policy": "strict-origin",
    "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    "Cache-Control": "no-store",
  });
  res.end(html);
}

function normalizarPontos(bruto) {
  let pares = [];
  if (Array.isArray(bruto)) {
    pares = bruto.map((p) => (Array.isArray(p) ? p.map(Number) : String(p).split(",").map(Number)));
  } else if (typeof bruto === "string" && bruto.trim()) {
    pares = bruto.split(";").map((par) => par.split(",").map(Number));
  }
  return pares
    .filter(
      (p) =>
        p.length === 2 &&
        Number.isFinite(p[0]) &&
        Number.isFinite(p[1]) &&
        Math.abs(p[0]) <= 90 &&
        Math.abs(p[1]) <= 180,
    )
    .slice(0, 20);
}

/* ---------------------------- Copel (energia) ---------------------------- */

let cacheCopel = { at: 0, ocorrencias: null };

async function ocorrenciasCopel() {
  const agora = Date.now();
  if (cacheCopel.ocorrencias && agora - cacheCopel.at < 60_000) {
    return { ocorrencias: cacheCopel.ocorrencias, erro: null, atualizadoEm: new Date(cacheCopel.at).toISOString() };
  }
  try {
    const dados = await buscarJson(COPEL_URL, { cabecalhos: { "User-Agent": UA_NOOS }, timeout: 20000 });
    if (!Array.isArray(dados.ocorrencias)) throw new Error("Resposta inesperada da Copel");
    const ocorrencias = dados.ocorrencias.filter((o) => o && o.municipio);
    cacheCopel = { at: Date.now(), ocorrencias };
    return { ocorrencias, erro: null, atualizadoEm: new Date(cacheCopel.at).toISOString() };
  } catch (_) {
    if (cacheCopel.ocorrencias) {
      return {
        ocorrencias: cacheCopel.ocorrencias,
        erro: "Não foi possível atualizar os dados da Copel agora. Mostrando a última leitura.",
        atualizadoEm: new Date(cacheCopel.at).toISOString(),
      };
    }
    return {
      ocorrencias: null,
      erro: "Não foi possível consultar a Copel agora. Tente novamente em instantes.",
      atualizadoEm: null,
    };
  }
}

// A API da Copel informa os horários em UTC-6. Converte para ISO (UTC).
function horaCopelParaIso(texto) {
  if (!texto) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(String(texto));
  if (!m) return null;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] + 6, +m[5], +(m[6] || 0))).toISOString();
}

function montarEnergia(copel, municipio, pontos, bairroUsuario) {
  if (!copel.ocorrencias) {
    return { ok: false, erro: copel.erro, atualizadoEm: null, bairroAproximado: bairroUsuario, interrupcoes: [] };
  }

  const bairroNorm = compacto(bairroUsuario);
  const daCidade = copel.ocorrencias.filter((o) => compacto(o.municipio) === municipio.compacto);

  // A Copel publica uma linha por ponto atingido. Agrupa por ocorrência + bairro
  // e soma os consumidores, como no painel oficial.
  const porLocalidade = new Map();
  for (const o of daCidade) {
    let dist = Infinity;
    if (Number.isFinite(o.latitude) && Number.isFinite(o.longitude)) {
      for (const [lat, lon] of pontos) {
        const d = distanciaMetros(lat, lon, o.latitude, o.longitude);
        if (d < dist) dist = d;
      }
    }
    const bairro = limparBairro(o.bairro);
    const chave = `${o.id_ocorrencia}|${bairro}`;
    const atual = porLocalidade.get(chave);
    if (atual) {
      atual.consumidores += Number(o.qtd_consumidores) || 0;
      if (dist < atual.distancia) atual.distancia = dist;
    } else {
      porLocalidade.set(chave, {
        id: o.id_ocorrencia,
        bairro,
        consumidores: Number(o.qtd_consumidores) || 0,
        inicio: horaCopelParaIso(o.data_inicio),
        previsao: horaCopelParaIso(o.previsao_restabelecimento),
        statusEquipe: o.status_equipe,
        programada: !!o.eh_programada,
        tipo: o.tipo_principal,
        tipoEvento: o.tipo_evento,
        distancia: dist,
      });
    }
  }

  const interrupcoes = [...porLocalidade.values()]
    .map((o) => {
      const noBairro = !!bairroNorm && compacto(o.bairro) === bairroNorm;
      const distancia = Number.isFinite(o.distancia) ? Math.round(o.distancia) : null;
      return {
        ...o,
        distancia,
        noBairro,
        afeta: noBairro || (distancia !== null && distancia <= 600),
      };
    })
    .sort((a, b) => Number(b.afeta) - Number(a.afeta) || (a.distancia ?? 1e9) - (b.distancia ?? 1e9));

  return { ok: true, erro: copel.erro, atualizadoEm: copel.atualizadoEm, bairroAproximado: bairroUsuario, interrupcoes };
}

/* ---------------------------- Sanepar (água) ----------------------------- */

async function paradasSanepar(pontos) {
  const geometry = JSON.stringify({ points: pontos.map(([lat, lon]) => [lon, lat]) });
  const qs = new URLSearchParams({
    geometry,
    geometryType: "esriGeometryMultipoint",
    inSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    outFields: "*",
    returnGeometry: "false",
    f: "json",
  });
  const dados = await buscarJson(`${SANEPAR_URL}?${qs}`, {
    cabecalhos: { "User-Agent": UA_NAVEGADOR, Referer: SANEPAR_REFERER },
    timeout: 20000,
  });
  if (dados.error) throw new Error(dados.error.message || "Erro da Sanepar");

  if (!Array.isArray(dados.features) || dados.exceededTransferLimit) throw new Error("Resposta incompleta da Sanepar");
  const vistas = new Set();
  const paradas = [];
  for (const a of (dados.features || []).map((f) => f.attributes || {})) {
    if (a.man_situacao === 4) continue;
    const parada = {
      protocolo: a.man_protocolo,
      situacao: a.man_situacao,
      situacaoTexto: SITUACAO_AGUA[a.man_situacao] || "Interrupção registrada",
      motivo: a.man_motivo || null,
      inicio: a.man_previsao_inicio || null,
      fim: a.man_previsao_fim || null,
      normalizacao: a.man_normalizacao_previsao || null,
    };
    // Polígonos sobrepostos podem repetir a mesma parada.
    const chave = [parada.situacao, parada.motivo, parada.inicio, parada.normalizacao].join("|");
    if (vistas.has(chave)) continue;
    vistas.add(chave);
    paradas.push(parada);
  }
  return paradas;
}

/* ------------------------ Geocodificador (Esri) -------------------------- */

const cacheSugestoesEsri = new Map();

/** Verifica se o texto do Esri pertence ao município informado (ex.: "Rua X, Irati, Paraná, 84500, BRA"). */
function pertenceAoCidade(texto, municipio) {
  const partes = String(texto || "").split(",").map((p) => normalizar(p));
  const temEstado = partes.some((p) => p === "PARANA");
  const temCidade = partes.some((p) => compacto(p) === municipio.compacto);
  return temEstado && temCidade;
}

async function sugestoesEsri(q, municipio) {
  const chave = `${municipio?.norm ?? "*"}|${normalizar(q)}`;
  const salvo = cacheSugestoesEsri.get(chave);
  if (salvo && Date.now() - salvo.at < 10 * 60_000) return salvo.dados;

  const local =
    municipio && Number.isFinite(municipio.lat) && Number.isFinite(municipio.lon)
      ? `${municipio.lon},${municipio.lat}`
      : ESRI_LOCAL_PR;
  const qs = new URLSearchParams({
    text: q,
    f: "json",
    maxSuggestions: "10",
    location: local,
    countryCode: "BRA",
    searchExtent: ESRI_EXTENT_PR,
  });
  const dados = await buscarJson(`${ESRI_BASE}/suggest?${qs}`, {
    cabecalhos: { "User-Agent": UA_NAVEGADOR },
    timeout: 8000,
  });
  if (!Array.isArray(dados.suggestions)) throw new Error("Busca indisponível");
  const lista = (dados.suggestions || [])
    .map((s) => ({ texto: s.text, magicKey: s.magicKey }))
    .filter(
      (s) => s.texto && TIPO_LOGRADOURO.test(s.texto) && (!municipio || pertenceAoCidade(s.texto, municipio)),
    )
    .slice(0, 8);

  cacheSugestoesEsri.set(chave, { at: Date.now(), dados: lista });
  if (cacheSugestoesEsri.size > 500) cacheSugestoesEsri.delete(cacheSugestoesEsri.keys().next().value);
  return lista;
}

const indiceBairros = MUNICIPIOS.flatMap(m => m.bairros.map(b => ({
  m, b, nome: normalizar(b.bairro),
})));

async function buscarLocais(consulta) {
  const [nome, filtro = ""] = consulta.split(",").map(s => s.trim());
  const termo = normalizar(nome).replace(/^BAIRRO /, "");
  if (termo.length < 2) return { locais: [] };
  const cidade = acharMunicipio(filtro);
  const aceita = m => cidade ? m === cidade : m.norm.includes(normalizar(filtro));
  const bairros = indiceBairros
    .filter(item => item.nome.includes(termo) && aceita(item.m))
    .sort((a, b) => Number(b.nome === termo) - Number(a.nome === termo)
      || a.nome.indexOf(termo) - b.nome.indexOf(termo) || b.m.pop - a.m.pop)
    .map(({ m, b }) => ({
      tipo: "bairro", municipio: m.nome, rua: b.bairro, bairro: b.bairro, pontos: [[b.lat, b.lon]],
    }));
  const ruas = [];
  let aviso;
  if (!/^bairro\s/i.test(nome)) {
    try {
      const sugestoes = await sugestoesEsri(cidade ? nome : consulta, cidade);
      for (const s of sugestoes) {
        const partes = s.texto.split(",").map(p => p.trim());
        const estado = partes.findLastIndex(p => ["PARANA", "PR"].includes(normalizar(p)));
        if (estado < 2) continue;
        const m = acharMunicipio(partes[estado - 1]);
        if (m && aceita(m)) ruas.push({ ...s, tipo: "rua", municipio: m.nome, rua: partes[0] });
      }
    } catch {
      aviso = "Busca de ruas indisponível. Tente novamente ou procure um bairro.";
    }
  }
  const vistos = new Set();
  const locais = [...bairros.filter(b => normalizar(b.rua) === termo), ...ruas,
    ...bairros.filter(b => normalizar(b.rua) !== termo)].filter(l => {
    const chave = [l.tipo, l.municipio, normalizar(l.rua)].join("|");
    if (vistos.has(chave)) return false;
    vistos.add(chave);
    return true;
  });
  let quantidadeBairros = 0;
  const cidades = !consulta.includes(",") && !/^bairro\s/i.test(nome)
    ? buscarMunicipios(nome).filter(m => normalizar(m.nome).startsWith(termo)).slice(0, 3)
      .map(m => ({ tipo: "cidade", municipio: m.nome, rua: m.nome }))
    : [];
  return { locais: [...cidades, ...locais.filter(l => l.tipo === "rua" || ++quantidadeBairros <= 15)], aviso };
}

async function geocodificarEsri(texto, magicKey, municipio) {
  const local =
    Number.isFinite(municipio.lat) && Number.isFinite(municipio.lon)
      ? `${municipio.lon},${municipio.lat}`
      : ESRI_LOCAL_PR;
  const qs = new URLSearchParams({
    f: "json",
    maxLocations: "6",
    outFields: "*",
    location: local,
    searchExtent: ESRI_EXTENT_PR,
  });
  if (magicKey) {
    qs.set("magicKey", magicKey);
    qs.set("SingleLine", texto);
  } else {
    qs.set("SingleLine", normalizar(texto).includes(municipio.norm) ? texto : `${texto}, ${municipio.nome}, PR`);
  }
  const dados = await buscarJson(`${ESRI_BASE}/findAddressCandidates?${qs}`, {
    cabecalhos: { "User-Agent": UA_NAVEGADOR },
    timeout: 8000,
  });
  const candidatos = (dados.candidates || []).filter((c) => {
    if (!c.location) return false;
    const a = c.attributes || {};
    if (normalizar(a.City || "") === municipio.norm) return true;
    return pertenceAoCidade(c.address, municipio);
  });
  const c = candidatos.find((x) => x.attributes && x.attributes.Addr_type === "StreetName") || candidatos[0];
  if (!c) return null;
  const rua = (c.attributes && c.attributes.ShortLabel) || (c.address || "").split(",")[0].trim();
  return { rua, pontos: [[c.location.y, c.location.x]] };
}

async function reverseEsri(lat, lon) {
  const qs = new URLSearchParams({ location: `${lon},${lat}`, f: "json", outFields: "*" });
  const dados = await buscarJson(`${ESRI_BASE}/reverseGeocode?${qs}`, {
    cabecalhos: { "User-Agent": UA_NAVEGADOR },
    timeout: 8000,
  });
  const a = dados.address;
  if (!a) return null;
  const municipio = acharMunicipio(a.City || "");
  if (!municipio) return null;
  const rua = a.Address || a.ShortLabel || null;
  return { rua, municipio };
}

/* --------------------------------- Rotas --------------------------------- */

function buscarMunicipios(q) {
  const termo = normalizar(q || "");
  let lista;
  if (!termo) {
    lista = [...MUNICIPIOS].sort((a, b) => b.pop - a.pop).slice(0, 8);
  } else {
    const tokens = termo.split(" ").filter(Boolean);
    lista = MUNICIPIOS.filter((m) =>
      tokens.every((t) => m.norm.split(" ").some((p) => p.startsWith(t)) || m.norm.includes(t)),
    );
    lista.sort(
      (a, b) => Number(b.norm.startsWith(termo)) - Number(a.norm.startsWith(termo)) || b.pop - a.pop,
    );
    lista = lista.slice(0, 10);
  }
  return lista.map((m) => ({ nome: m.nome, pop: m.pop }));
}

async function localizacao(lat, lon) {
  let rua = null;
  let municipio = null;

  try {
    const esri = await reverseEsri(lat, lon);
    if (esri) {
      rua = esri.rua;
      municipio = esri.municipio;
    }
  } catch (_) {
    // tenta o OpenStreetMap
  }

  if (!municipio) {
    try {
      const dados = await buscarJson(`${PHOTON_REVERSE}?lat=${lat}&lon=${lon}&limit=5`, {
        cabecalhos: { "User-Agent": UA_NOOS },
        timeout: 10000,
      });
      const feats = dados.features || [];
      const candidatos = feats.filter((f) => f.properties && f.properties.state === "Paraná");
      const f =
        candidatos.find((x) => x.properties.osm_key === "highway" || x.properties.street) || candidatos[0];
      if (f) {
        const m = acharMunicipio(f.properties.city || "");
        if (m) {
          municipio = m;
          rua = f.properties.street || f.properties.name || null;
        }
      }
    } catch (_) {
      // sem resultado
    }
  }

  if (!municipio) return { foraDeCobertura: true };

  return {
    municipio: municipio.nome,
    rua,
    pontos: [[lat, lon]],
    bairroAproximado: bairroAproximado(municipio, [[lat, lon]]),
  };
}

async function situacao(municipio, pontos, bairroInformado = null) {
  const bairro = bairroInformado || bairroAproximado(municipio, pontos);
  const [copel, agua] = await Promise.all([
    ocorrenciasCopel(),
    paradasSanepar(pontos).then(
      (paradas) => ({ ok: true, erro: null, paradas }),
      () => ({
        ok: false,
        erro: "Não foi possível consultar a Sanepar agora. Tente novamente em instantes.",
        paradas: [],
      }),
    ),
  ]);
  return {
    municipio: municipio.nome,
    bairroAproximado: bairro,
    energia: montarEnergia(copel, municipio, pontos, bairro),
    agua,
  };
}

/* ----------------------- Avisos por e-mail / WhatsApp -------------------- */

const ARQ_INSCRICOES = path.join(DATA_DIR, "inscricoes.json");

function publicUrl() {
  return (process.env.PUBLIC_URL || `http://${HOST}:${PORT}`).replace(/\/+$/, "");
}

function cadastroNoSitePublico() {
  return HOST === "127.0.0.1" && publicUrl() === "https://caiuai.guilhermeh.me";
}

function emailConfigurado() {
  return !!(process.env.RESEND_API_KEY || (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS && process.env.EMAIL_FROM));
}

function whatsappConfigurado() {
  return !!(process.env.EVOLUTION_API_URL && process.env.EVOLUTION_API_KEY && process.env.EVOLUTION_INSTANCE);
}

function intervaloMonitor() {
  const n = Number(process.env.INTERVALO_MS);
  return Number.isFinite(n) && n >= 5000 ? n : 120_000;
}

function lerInscricoes() {
  try {
    const dados = JSON.parse(fs.readFileSync(ARQ_INSCRICOES, "utf8"));
    if (!Array.isArray(dados)) throw new Error("Arquivo de inscrições inválido");
    return dados;
  } catch (erro) {
    if (erro.code === "ENOENT") return [];
    throw erro;
  }
}

function gravarInscricoes(lista) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const temporario = `${ARQ_INSCRICOES}.tmp`;
  fs.writeFileSync(temporario, JSON.stringify(lista, null, 2));
  fs.renameSync(temporario, ARQ_INSCRICOES);
}

function lerCorpoJson(req, limite = 8192) {
  return new Promise((resolve, reject) => {
    const partes = [];
    let total = 0;
    req.on("data", (parte) => {
      total += parte.length;
      if (total > limite) {
        reject(new Error("grande"));
        req.destroy();
        return;
      }
      partes.push(parte);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(partes).toString("utf8") || "{}"));
      } catch (_) {
        reject(new Error("json"));
      }
    });
    req.on("error", reject);
  });
}

function normalizarEmail(valor) {
  const email = String(valor || "").trim().toLowerCase();
  if (!email) return null;
  if (email.length > 254 || /[,;<>"]/u.test(email) || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return undefined;
  return email;
}

function normalizarWhatsapp(valor) {
  let digitos = String(valor || "").replace(/\D/g, "");
  if (!digitos) return null;
  if (digitos.length === 10 || digitos.length === 11) digitos = `55${digitos}`;
  if (!/^55\d{10,11}$/.test(digitos)) return undefined;
  return digitos;
}

// Uma inscrição pode ser gerenciada no navegador de origem e no de confirmação.
function controle(req, res) {
  const seguro = publicUrl().startsWith("https:");
  const nome = seguro ? "__Host-caiuai" : "caiuai-local";
  const valor = (req.headers.cookie || "").split(";").map(x => x.trim())
    .find(x => x.startsWith(nome + "="))?.slice(nome.length + 1);
  const chave = /^[a-f0-9]{64}$/.test(valor || "") ? valor : crypto.randomBytes(32).toString("hex");
  res.setHeader("Set-Cookie", `${nome}=${chave}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax${seguro ? "; Secure" : ""}`);
  return crypto.createHash("sha256").update(chave).digest("hex");
}

// A confirmação acrescenta o navegador que abriu o link por último.
function podeCopiar(s, dono) {
  return !!s.confirmado && s.controles?.at(-1) === dono;
}

function meusAvisos(lista, dono) {
  return lista.filter(s => s.controles?.includes(dono) && (!s.expira || s.expira > Date.now()))
    .map(s => ({ municipio: s.municipio, rua: s.rua, tipo: s.tipoLocal, bairro: s.bairro, pontos: s.tipoLocal === "bairro" ? s.pontos : undefined,
      canal: s.email ? "E-mail" : "WhatsApp", ativo: !!s.ativo, pendente: !s.confirmado, copiavel: podeCopiar(s, dono) }));
}

function definirAtivo(s, ativo) {
  if (s.ativo === ativo) return;
  s.ativo = ativo;
  s.revisao = (s.revisao || 0) + 1;
  delete s.assinatura;
}

function alterarAvisos(dados, dono) {
  const local = normalizarLocalComunidade(dados);
  if (!local || !["pausar", "retomar", "remover"].includes(dados.acao)) return null;
  if (dados.canal !== undefined && !["E-mail", "WhatsApp"].includes(dados.canal)) return null;
  const lista = lerInscricoes();
  let vinculados = 0;
  const novas = lista.filter(s => {
    if (!s.controles?.includes(dono) || chaveComunidade(s.tipoLocal, s.municipio, s.rua) !== local.chave) return true;
    if (dados.canal !== undefined && dados.canal !== (s.email ? "E-mail" : "WhatsApp")) return true;
    vinculados++;
    if (dados.acao === "remover" || (!s.confirmado && dados.acao === "pausar")) return false;
    if (s.confirmado) definirAtivo(s, dados.acao === "retomar");
    return true;
  });
  if (vinculados) gravarInscricoes(novas);
  return { canais: meusAvisos(novas, dono), vinculados };
}

async function prepararLocal(dados, dono) {
  const municipio = acharMunicipio(dados.municipio || "");
  if (!municipio) return { status: 400, erro: "Escolha um município do Paraná." };
  const rua = String(dados.rua || "").trim().slice(0, 120);
  if (!rua) return { status: 400, erro: "Informe a rua ou o bairro." };
  const tipoLocal = dados.tipoLocal === "bairro" ? "bairro" : "rua";
  const bairroInformado = String(dados.bairro || "").trim().slice(0, 80) || null;

  let pontos = normalizarPontos(dados.pontos);
  if (!pontos.length && tipoLocal === "bairro") {
    const b = municipio.bairros.find((x) => compacto(x.bairro) === compacto(bairroInformado || rua));
    if (b) pontos = [[b.lat, b.lon]];
  }
  if (!pontos.length) {
    const texto = String(dados.texto || rua).slice(0, 180).trim();
    let geo = null;
    try {
      geo = await geocodificarEsri(texto, dados.magicKey || null, municipio);
    } catch (_) {
      return { status: 502, erro: "O serviço de busca de endereços não respondeu. Tente novamente em instantes." };
    }
    if (!geo) {
      return { status: 404, erro: `Não encontrei essa rua em ${municipio.nome}. Confira o nome e tente de novo.` };
    }
    pontos = geo.pontos;
  }

  const chaveRua = `${municipio.compacto}|${tipoLocal}|${compacto(rua)}`;
  return { local: { controles: [dono], chaveRua, tipoLocal, municipio: municipio.nome, rua, pontos, bairro: bairroInformado } };
}

async function copiarAvisos(dados, dono) {
  const origem = dados.origem && normalizarLocalComunidade(dados.origem);
  const destino = normalizarLocalComunidade({ ...dados, nome: dados.rua });
  if (!origem || !destino || origem.chave === destino.chave) return { status: 400, erro: "Escolha dois locais diferentes." };
  const daOrigem = s => podeCopiar(s, dono) && chaveComunidade(s.tipoLocal, s.municipio, s.rua) === origem.chave;
  const indisponivel = { status: 409, erro: "Não há canais confirmados neste navegador para copiar desse local." };
  if (!lerInscricoes().some(daOrigem)) return indisponivel;
  const preparo = await prepararLocal(dados, dono);
  if (preparo.erro) return preparo;
  const { local } = preparo;
  // Releia depois da geocodificação e grave todos os canais juntos.
  const lista = lerInscricoes().filter(s => !s.expira || s.expira > Date.now());
  const fontes = lista.filter(daOrigem);
  if (!fontes.length) return indisponivel;
  for (const fonte of fontes) {
    const campo = fonte.email ? "email" : "whatsapp";
    const atual = lista.find(s => s.chaveRua === local.chaveRua && s[campo] === fonte[campo]);
    if (atual) {
      if (!atual.confirmado || !atual.controles?.includes(dono)) {
        return { status: 409, erro: "Já existe uma inscrição pendente ou de outro navegador no destino. Confira seus avisos." };
      }
      definirAtivo(atual, !!fonte.ativo);
      continue;
    }
    if (lista.length >= 20000) return { status: 409, erro: "Limite de inscrições atingido." };
    lista.push({ ...local, id: crypto.randomUUID(), token: crypto.randomBytes(32).toString("hex"),
      [campo]: fonte[campo], confirmado: true, ativo: !!fonte.ativo });
  }
  gravarInscricoes(lista);
  return { status: 200, corpo: { canais: meusAvisos(lista, dono) } };
}

async function criarInscricao(dados, dono) {
  const email = normalizarEmail(dados.email);
  if (email === undefined) return { status: 400, erro: "Informe um e-mail válido." };
  const whatsapp = normalizarWhatsapp(dados.whatsapp);
  if (whatsapp === undefined) return { status: 400, erro: "Informe um WhatsApp com DDD, ex.: (42) 99999-9999." };
  if (!email && !whatsapp) return { status: 400, erro: "Informe um e-mail, um WhatsApp ou os dois." };
  const preparo = await prepararLocal(dados, dono);
  if (preparo.erro) return preparo;
  const { local } = preparo;
  const pedidos = [];
  if (email) pedidos.push(solicitarCanal(local, "email", email, emailConfigurado()));
  if (whatsapp) pedidos.push(solicitarCanal(local, "whatsapp", whatsapp, whatsappConfigurado()));
  const resultados = await Promise.all(pedidos);
  const mensagem = resultados.filter(r => !r.erro).map(r => r.mensagem).join(" ");
  const aviso = resultados.filter(r => r.erro).map(r => r.mensagem).join(" ");
  if (!mensagem) return { status: 503, erro: aviso };
  return { status: 202, corpo: { ok: true, mensagem, aviso } };
}

async function solicitarCanal(local, canal, destino, configurado) {
  const nome = canal === "email" ? "E-mail" : "WhatsApp";
  if (!configurado) return { erro: true, mensagem: `${nome} indisponível no servidor.` };
  const agora = Date.now();
  const lista = lerInscricoes().filter(s => !s.expira || s.expira > agora);
  const mesmoDestino = lista.filter(s => s[canal] === destino);
  if (mesmoDestino.some(s => s.chaveRua === local.chaveRua && s.confirmado)) {
    return { mensagem: `${nome} já cadastrado. Confira o estado em Meus locais.` };
  }
  if (mesmoDestino.some(s => s.solicitadoEm > agora - 60000)) {
    return { erro: true, mensagem: `${nome} solicitado recentemente. Aguarde um minuto antes de tentar novamente.` };
  }
  const novas = lista.filter(s => !(s[canal] === destino && s.chaveRua === local.chaveRua && s.expira));
  if (novas.length >= 20000) return { erro: true, mensagem: "Limite de inscrições atingido." };
  const codigo = crypto.randomBytes(32).toString("hex");
  const sub = { ...local, id: crypto.randomUUID(), [canal]: destino, ativo: false,
    solicitadoEm: agora, expira: agora + 1800000, codigo };
  gravarInscricoes([...novas, sub]);
  const texto = `Confirme seus avisos do CaiuAI em ${local.municipio} em até 30 minutos. Confira o endereço antes de confirmar. Se não solicitou, ignore esta mensagem.\n${publicUrl()}/api/inscricoes/confirmar?token=${codigo}`;
  try {
    if (canal === "email") {
      const html = emailHtml(sub, "Confirme seus avisos", [
        "Confira o endereço e confirme em até 30 minutos para receber avisos de interrupção e retorno de energia ou água.",
        "Se você não fez este pedido, ignore esta mensagem.",
      ]);
      if (!await enviarEmail(sub, "CaiuAI — Confirme seus avisos", texto, html)) {
        return { erro: true, mensagem: "A solicitação de e-mail não está mais válida." };
      }
    }
    else await enviarWhatsapp(destino, texto);
    return { mensagem: `${nome} enviado. Abra o link e confirme em até 30 minutos.` };
  } catch {
    gravarInscricoes(lerInscricoes().filter(s => s.codigo !== codigo));
    return { erro: true, mensagem: `Falha ao enviar a confirmação por ${nome}. Tente novamente.` };
  }
}

function gerenciarCanal(req, res, url, confirmar) {
  const token = url.searchParams.get("token");
  const lista = lerInscricoes();
  const sub = token && lista.find(s => confirmar ? s.codigo === token && s.expira > Date.now() : s.token === token);
  if (!sub) return responderHtml(res, "invalido");
  if (req.method === "GET") return responderHtml(res, confirmar ? "confirmar" : "cancelar", sub);
  if (confirmar) {
    sub.controles = [...new Set([...(sub.controles || []), controle(req, res)])];
    delete sub.codigo;
    delete sub.expira;
    sub.confirmado = true;
    sub.ativo = true;
    sub.token = crypto.randomBytes(32).toString("hex");
    gravarInscricoes(lista);
  } else {
    gravarInscricoes(lista.filter(s => s !== sub));
  }
  return responderHtml(res, confirmar ? "ativo" : "cancelado", sub);
}

const fmtQuando = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function formatarQuando(valor) {
  if (!valor) return null;
  const d = new Date(valor);
  if (!Number.isNaN(d.getTime())) return fmtQuando.format(d).replace(",", " às");
  const m = /^(\d{2}\/\d{2})\/\d{4}\s+(\d{2}:\d{2})/.exec(String(valor).trim());
  return m ? `${m[1]} às ${m[2]}` : String(valor);
}

function assinaturaSituacao(s) {
  const partes = [];
  if (s.energia.ok) {
    for (const i of s.energia.interrupcoes) if (i.afeta) partes.push(`energia|${i.id}|${i.bairro}`);
  }
  if (s.agua.ok) {
    for (const p of s.agua.paradas) {
      if (p.situacao !== 4) partes.push(`agua|${p.situacao}|${p.motivo ?? ""}|${p.inicio ?? ""}`);
    }
  }
  return partes.sort().join(";");
}

function tituloSituacao(s) {
  const partes = [];
  if (s.energia.ok) {
    const afetando = s.energia.interrupcoes.filter((i) => i.afeta);
    if (afetando.length) {
      partes.push(afetando.every((i) => i.programada) ? "Desligamento de energia programado" : "Falha de energia elétrica");
    }
  }
  if (s.agua.ok && s.agua.paradas.length) {
    const paradas = s.agua.paradas;
    if (paradas.some((p) => p.situacao === 2)) partes.push("Falha no abastecimento de água");
    else if (paradas.every((p) => p.situacao === 1)) partes.push("Manutenção programada no abastecimento de água");
    else partes.push("Abastecimento de água em normalização");
  }
  return partes.join(" e ");
}

function linhasSituacao(s) {
  const linhas = [];
  if (s.energia.ok) {
    for (const i of s.energia.interrupcoes) {
      if (!i.afeta) continue;
      const inicio = i.inicio ? ` desde ${formatarQuando(i.inicio)}` : "";
      const previsao = i.previsao ? `; previsão de retorno: ${formatarQuando(i.previsao)}` : "";
      linhas.push(
        `Energia elétrica (Copel): ${i.programada ? "desligamento programado" : "falha de energia"} no bairro ${i.bairro}, ${i.consumidores} consumidor(es)${inicio}${previsao}.`,
      );
    }
  }
  if (s.agua.ok) {
    for (const p of s.agua.paradas) {
      if (p.situacao === 4) continue;
      const motivo = p.motivo
        ? ` Motivo: ${String(p.motivo).charAt(0) + String(p.motivo).slice(1).toLowerCase()}.`
        : "";
      const inicio = p.inicio ? ` Início: ${formatarQuando(p.inicio)}.` : "";
      const previsao = p.normalizacao
        ? ` Previsão de normalização: ${formatarQuando(p.normalizacao)}.`
        : p.fim
          ? ` Previsão de fim: ${formatarQuando(p.fim)}.`
          : "";
      linhas.push(`Água (Sanepar): ${p.situacaoTexto.toLowerCase()}.${motivo}${inicio}${previsao}`);
    }
  }
  return linhas;
}

function emailHtml(sub, titulo, linhas) {
  const base = publicUrl();
  const confirmar = !sub.confirmado;
  const link = confirmar ? `${base}/api/inscricoes/confirmar?token=${sub.codigo}` : `${base}/#consulta`;
  const cancelar = `${base}/api/inscricoes/cancelar?token=${sub.token}`;
  const local = sub.tipoLocal === "bairro" ? "Bairro " + sub.rua : sub.rua;
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#f5f7fb;font-family:Inter,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#f5f7fb"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;background:#fff;border:1px solid #dce3ed;border-radius:20px;text-align:left">
<tr><td bgcolor="#0d1a32" style="padding:26px 24px;border-radius:20px 20px 0 0;color:#fff;background-image:linear-gradient(105deg,#0d1a32,#102c54)">
<b style="font-size:22px;letter-spacing:-1px">caiu<span style="color:#74c2ff">ai</span></b>
<h1 style="margin:20px 0 0;font-size:25px;line-height:1.25;letter-spacing:-.6px">${escapar(titulo)}</h1></td></tr>
<tr><td style="padding:24px;color:#495970;font-size:15px;line-height:1.55;overflow-wrap:anywhere">
<div style="padding:14px 16px;background:#f5f8fc;border:1px solid #dce3ed;border-radius:12px;margin-bottom:20px">
<strong style="font-size:17px;color:#101b30">${escapar(local)}</strong><br>${escapar(sub.municipio)} · PR</div>
${linhas.map(l => `<p style="margin:0 0 16px">${escapar(l)}</p>`).join("")}
<a href="${escapar(link)}" style="display:block;background:#155dfc;color:#fff;text-decoration:none;text-align:center;padding:13px;border-radius:10px;font-weight:bold">${confirmar ? "Confirmar avisos" : "Consultar endereço"}</a>
${confirmar ? "" : `<p style="margin:22px 0 0;text-align:center;font-size:13px">Você ativou os avisos para este local.<br><a style="color:#465875" href="${escapar(cancelar)}">Cancelar avisos por e-mail</a></p>`}
</td></tr></table></td></tr></table></body></html>`;
}

function alertaVigente(atual, sub) {
  return atual.id === sub.id && atual.confirmado && atual.ativo &&
    atual.token === sub.token && atual.revisao === sub.revisao;
}

async function enviarEmail(sub, assunto, texto, html) {
  const para = sub.email;
  // A preparação do SMTP pode terminar depois de uma pausa ou exclusão.
  const transporte = !process.env.RESEND_API_KEY && process.env.SMTP_HOST ? await transporteSMTP() : null;
  const vigente = lerInscricoes().some(atual => atual.email === para && (sub.confirmado
    ? alertaVigente(atual, sub)
    : atual.id === sub.id && atual.codigo === sub.codigo && atual.expira > Date.now()));
  if (!vigente) return false;
  const remetente = process.env.EMAIL_FROM || "caiuai <onboarding@resend.dev>";
  if (process.env.RESEND_API_KEY) {
    const resp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: remetente, to: [para], subject: assunto, text: texto, html }),
      signal: AbortSignal.timeout(15000),
    });
    if (!resp.ok) {
      const detalhe = (await resp.text().catch(() => "")).slice(0, 200);
      throw new Error(`Resend HTTP ${resp.status}: ${detalhe}`);
    }
    return true;
  }
  if (transporte) {
    await transporte.sendMail({ from: remetente, to: para, subject: assunto, text: texto, html });
    return true;
  }
  throw new Error("e-mail não configurado no servidor");
}

async function enviarWhatsapp(numero, texto) {
  if (!whatsappConfigurado()) throw new Error("WhatsApp indisponível");
  await evolution("message/sendText", { number: numero, text: texto, delay: 1200, linkPreview: false });
}

let monitorRodando = false;

// Apenas os campos do monitor são mesclados, sem sobrescrever alterações feitas durante os awaits.
function salvarLeitura(sub) {
  const lista = lerInscricoes();
  const atual = lista.find(s => alertaVigente(s, sub));
  if (!atual) return;
  const { assinatura, ultimoEnvioEm, ultimoErro } = sub;
  Object.assign(atual, { assinatura, ultimoEnvioEm, ultimoErro });
  gravarInscricoes(lista);
}

export async function verificarInscricoes(consultar = situacao) {
  if (monitorRodando) return;
  monitorRodando = true;
  try {
    const lista = lerInscricoes();

    const base = publicUrl();

    for (const sub of lista) {
      if (!sub.confirmado || !sub.ativo || !Array.isArray(sub.pontos) || !sub.pontos.length) continue;
      const municipio = acharMunicipio(sub.municipio);
      if (!municipio) continue;
      const podeEmail = !!sub.email && emailConfigurado();
      const podeWhats = !!sub.whatsapp && whatsappConfigurado();
      if (!podeEmail && !podeWhats) continue;

      let s = null;
      try {
        s = await consultar(municipio, sub.pontos, sub.bairro || null);
      } catch (_) {
        continue;
      }
      if (!s.energia.ok || s.energia.erro || !s.agua.ok || s.agua.erro) continue;
      if (!lerInscricoes().some(atual => alertaVigente(atual, sub))) continue;

      const assinatura = assinaturaSituacao(s);
      // Primeira leitura só guarda a referência, sem enviar mensagem.
      if (typeof sub.assinatura !== "string") {
        sub.assinatura = assinatura;
        salvarLeitura(sub);
        continue;
      }
      if (assinatura === sub.assinatura) continue;

      const rodape = `\n\nVocê recebe estes avisos porque ativou as atualizações em ${base}.\nPara cancelar: ${base}/api/inscricoes/cancelar?token=${sub.token}`;
      const rotulo = sub.tipoLocal === "bairro" ? `Bairro ${sub.rua}` : sub.rua;
      const titulo = assinatura ? tituloSituacao(s) || "Atualização no abastecimento" : "Situação normalizada";
      const linhas = assinatura ? linhasSituacao(s) : ["Não há interrupções de energia ou de água registradas para este local no momento."];
      const assunto = `caiuai — ${rotulo}, ${sub.municipio}: ${titulo}`;
      const corpo = [`${rotulo}, ${sub.municipio} (PR)`, "", ...linhas, "", `Consulta: ${base}/#consulta`].join("\n");

      const erros = [];
      let entregues = 0;
      if (podeEmail) {
        try {
          if (!await enviarEmail(sub, assunto, corpo + rodape, emailHtml(sub, titulo, linhas))) continue;
          entregues++;
        } catch (e) {
          erros.push(`e-mail: ${e.message}`);
        }
      }
      if (podeWhats) {
        try {
          await enviarWhatsapp(sub.whatsapp, `${assunto}\n\n${corpo}${rodape}`);
          entregues++;
        } catch (e) {
          erros.push(`WhatsApp: ${e.message}`);
        }
      }

      if (entregues > 0) {
        sub.assinatura = assinatura;
        sub.ultimoEnvioEm = new Date().toISOString();
      }
      sub.ultimoErro = erros.length ? erros.join(" | ") : null;
      if (erros.length)       console.warn(`[avisos] ${rotulo}, ${sub.municipio}: ${sub.ultimoErro}`);
      salvarLeitura(sub);
    }


  } finally {
    monitorRodando = false;
  }
}

/* --------------------------- Comunidade (relatos) ------------------------ */

const ARQ_COMUNIDADE = path.join(DATA_DIR, "comunidade.json");
const SINTOMAS = {
  energia: ["meia_fase", "falhando", "caindo"],
  agua: ["so_ar", "agua_fraca", "sem_agua"],
};
const NOMES_SINTOMAS = {
  meia_fase: "Meia fase",
  falhando: "Falhando",
  caindo: "Caindo",
  so_ar: "Só ar",
  agua_fraca: "Água fraca",
  sem_agua: "Sem água",
};

function lerComunidade() {
  try {
    const dados = JSON.parse(fs.readFileSync(ARQ_COMUNIDADE, "utf8"));
    return {
      locais: dados.locais || {},
      atualizacoes: dados.atualizacoes || {},
      relatos: Array.isArray(dados.relatos) ? dados.relatos : [],
      sintomas: dados.sintomas && typeof dados.sintomas === "object" ? dados.sintomas : {},
    };
  } catch (erro) {
    if (erro.code !== "ENOENT") throw erro;
    return { relatos: [], sintomas: {}, locais: {}, atualizacoes: {} };
  }
}

function gravarComunidade(dados) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const temporario = `${ARQ_COMUNIDADE}.tmp`;
  fs.writeFileSync(temporario, JSON.stringify(dados, null, 2));
  fs.renameSync(temporario, ARQ_COMUNIDADE);
}

function chaveComunidade(tipoLocal, municipio, nome) {
  return `${tipoLocal === "bairro" ? "b" : "r"}|${compacto(municipio)}|${compacto(nome)}`;
}

function normalizarDispositivo(valor) {
  const d = String(valor || "").replace(/[^a-zA-Z0-9-]/g, "").slice(0, 64);
  return d || "anon";
}

function normalizarLocalComunidade(fonte) {
  const municipio = acharMunicipio(fonte.municipio || "");
  const nome = String(fonte.nome || "").trim().slice(0, 120);
  if (!municipio || !nome) return null;
  const tipoLocal = fonte.tipoLocal === "bairro" ? "bairro" : "rua";
  return {
    tipoLocal,
    municipio: municipio.nome,
    nome,
    chave: chaveComunidade(tipoLocal, municipio.nome, nome),
  };
}

function relatoPublico(r, dispositivo) {
  const cima = Array.isArray(r.votos?.cima) ? r.votos.cima : [];
  const baixo = Array.isArray(r.votos?.baixo) ? r.votos.baixo : [];
  const voltouPor = Array.isArray(r.voltouPor) ? r.voltouPor : [];
  return {
    id: r.id,
    servico: r.servico,
    inicio: r.inicio,
    fim: r.fim || null,
    duracaoMs: r.fim ? Math.max(0, new Date(r.fim).getTime() - new Date(r.inicio).getTime()) : null,
    votosCima: cima.length,
    votosBaixo: baixo.length,
    meuVoto: cima.includes(dispositivo) ? "cima" : baixo.includes(dispositivo) ? "baixo" : null,
    euVoltei: voltouPor.includes(dispositivo),
  };
}

function sintomasDoLocal(com, chave, servico, dispositivo) {
  const guardados = com.sintomas[`${chave}|${servico}`] || {};
  return SINTOMAS[servico].map((chaveSintoma) => {
    const votantes = Array.isArray(guardados[chaveSintoma]) ? guardados[chaveSintoma] : [];
    return {
      chave: chaveSintoma,
      rotulo: NOMES_SINTOMAS[chaveSintoma],
      total: votantes.length,
      votou: votantes.includes(dispositivo),
    };
  });
}

const fmtYmdComunidade = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Conta os relatos do local por dia (14 dias), mês (12 meses) e ano (5 anos). */
function graficoDoLocal(relatos) {
  const agora = new Date();
  const dias = [];
  const meses = [];
  const anos = [];
  const mapaDia = new Map();
  const mapaMes = new Map();
  const mapaAno = new Map();

  for (let i = 13; i >= 0; i--) {
    const chave = fmtYmdComunidade.format(new Date(agora.getTime() - i * 86400000));
    const ponto = { rotulo: `${chave.slice(8, 10)}/${chave.slice(5, 7)}`, agua: 0, energia: 0 };
    mapaDia.set(chave, ponto);
    dias.push(ponto);
  }

  const [anoAtual, mesAtual] = fmtYmdComunidade.format(agora).split("-").map(Number);
  for (let i = 11; i >= 0; i--) {
    const d = new Date(Date.UTC(anoAtual, mesAtual - 1 - i, 1));
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + 1;
    const chave = `${y}-${String(m).padStart(2, "0")}`;
    const ponto = { rotulo: `${String(m).padStart(2, "0")}/${String(y).slice(2)}`, agua: 0, energia: 0 };
    mapaMes.set(chave, ponto);
    meses.push(ponto);
  }
  for (let i = 4; i >= 0; i--) {
    const y = anoAtual - i;
    const ponto = { rotulo: String(y), agua: 0, energia: 0 };
    mapaAno.set(String(y), ponto);
    anos.push(ponto);
  }

  for (const r of relatos) {
    const d = new Date(r.inicio);
    if (Number.isNaN(d.getTime())) continue;
    const ymd = fmtYmdComunidade.format(d);
    const campo = r.servico === "agua" ? "agua" : "energia";
    const pd = mapaDia.get(ymd);
    if (pd) pd[campo]++;
    const pm = mapaMes.get(ymd.slice(0, 7));
    if (pm) pm[campo]++;
    const pa = mapaAno.get(ymd.slice(0, 4));
    if (pa) pa[campo]++;
  }

  return { dia: dias, mes: meses, ano: anos };
}

// Guarda a referência pública da rua, nunca a posição GPS do morador.
const referencias = new Map();
function lembrarRua(m, nome, pontos, geocodificada) {
  if (!nome || !pontos.length || nome === "Minha localização") return;
  const bairro = bairroAproximado(m, pontos);
  const b = m.bairros.find(item => item.bairro === bairro);
  if (!b) return;
  const chave = chaveComunidade("rua", m.nome, nome);
  if (!geocodificada && referencias.has(chave)) return;
  const ref = { nome, bairro, ponto: geocodificada ? pontos[0] : [b.lat, b.lon], geocodificada };
  referencias.set(chave, ref);
  if (referencias.size > 3000) referencias.delete(referencias.keys().next().value);
  const com = lerComunidade();
  if (!com.locais[chave] && (com.relatos.some(r => r.local === chave) ||
      Object.keys(com.sintomas).some(k => k.startsWith(chave + "|")))) {
    com.locais[chave] = ref;
    gravarComunidade(com);
  }
}

// A referência postal e o ponto de bairro mais próximo podem ser diferentes.
async function completarRua(local) {
  if (local?.tipoLocal !== "rua" || local.nome === "Minha localização") return;
  const { chave, municipio, nome } = local;
  const m = acharMunicipio(municipio);
  const salva = lerComunidade().locais[chave];
  let ref = referencias.get(chave) || salva;
  if (!ref) {
    try {
      const geo = await geocodificarEsri(nome, null, m);
      if (!geo || compacto(geo.rua) !== compacto(nome)) return;
      lembrarRua(m, nome, geo.pontos, true);
      ref = referencias.get(chave);
    } catch { return; }
  }
  if (!ref || salva?.bairroPostal || ref.bairroPostal) return;
  try {
    const rua = nome.replace(TIPO_LOGRADOURO, "").trim();
    if (rua.length < 3) return;
    const url = "https://viacep.com.br/ws/PR/" + encodeURIComponent(municipio) + "/" + encodeURIComponent(rua) + "/json/";
    const lista = await buscarJson(url, { timeout: 3500 });
    const bairros = new Set(lista.filter(r => r.uf === "PR" && compacto(r.localidade) === m.compacto &&
      compacto(r.logradouro) === compacto(nome) && r.bairro).map(r => compacto(r.bairro)));
    const bairro = m.bairros.find(b => bairros.has(compacto(b.bairro)));
    if (bairros.size !== 1 || !bairro) return;
    ref.bairroPostal = bairro.bairro;
    const atual = lerComunidade();
    if (atual.locais[chave]) {
      atual.locais[chave].bairroPostal = bairro.bairro;
      gravarComunidade(atual);
    }
  } catch {
    // A indisponibilidade da consulta postal não impede o registro local.
  }
}

async function atualizarReferenciasAntigas() {
  for (const [chave, ref] of Object.entries(lerComunidade().locais)) {
    const m = MUNICIPIOS.find(m => m.compacto === chave.split("|")[1]);
    if (m && !ref.bairroPostal) await completarRua({ tipoLocal: "rua", municipio: m.nome, nome: ref.nome, chave });
  }
}

function anexarReferencia(com, local) {
  const ref = referencias.get(local.chave);
  if (ref && (!com.locais[local.chave] || ref.geocodificada)) {
    com.locais[local.chave] = { ...com.locais[local.chave], ...ref };
  }
}

function mapaMunicipio(m) {
  const com = lerComunidade();
  const locais = new Map(Object.entries(com.locais).filter(([k]) => k.startsWith("r|" + m.compacto + "|")));
  for (const b of m.bairros) {
    locais.set(chaveComunidade("bairro", m.nome, b.bairro),
      { nome: b.bairro, bairro: b.bairro, ponto: [b.lat, b.lon] });
  }
  const pontos = [];
  for (const [chave, ref] of locais) {
    const relatos = com.relatos.filter(r => r.local === chave);
    const servicos = [];
    for (const servico of ["energia", "agua"]) {
      const falhas = relatos.filter(r => r.servico === servico);
      const aberta = falhas.some(r => !r.fim);
      const sintomas = sintomasDoLocal(com, chave, servico, "").filter(s => s.total).map(s => {
        const quando = com.atualizacoes[chave + "|" + servico + "|" + s.chave];
        const fim = falhas.findLast(r => r.fim)?.fim;
        return { rotulo: s.rotulo, total: s.total, quando,
          recente: !!quando && Date.now() - quando < 86400000 && (!fim || quando > Date.parse(fim)) };
      });
      if (falhas.length || sintomas.length) servicos.push({ servico, aberta, abertas: falhas.filter(r => !r.fim).length, sintomas, encerradas: falhas.filter(r => r.fim).length });
    }
    if (servicos.length) pontos.push({ ...ref, tipo: chave.startsWith("b|") ? "bairro" : "rua", servicos });
  }
  return { centro: [m.lat, m.lon], pontos };
}

function comunidadeDoLocal(local, dispositivo) {
  const com = lerComunidade();
  const chaves = [local.chave];
  if (local.tipoLocal === "bairro") {
    for (const [chave, ref] of Object.entries(com.locais)) {
      if (chave.startsWith("r|" + compacto(local.municipio) + "|") && [ref.bairro, ref.bairroPostal].some(b => b && compacto(b) === compacto(local.nome))) chaves.push(chave);
    }
  }
  const publico = r => ({ ...relatoPublico(r, dispositivo), origem: com.locais[r.local]?.nome || local.nome,
    direto: r.local === local.chave });
  function totais(servico) {
    const itens = sintomasDoLocal(com, local.chave, servico, dispositivo);
    for (const chave of chaves.slice(1)) {
      sintomasDoLocal(com, chave, servico, dispositivo).forEach((s,i) => {
        itens[i].total += s.total;
        if (s.total) (itens[i].origens ??= []).push(com.locais[chave].nome + " (" + s.total + ")");
      });
    }
    return itens;
  }
  const relatos = com.relatos
    .filter((r) => chaves.includes(r.local))
    .sort((a, b) => new Date(b.inicio).getTime() - new Date(a.inicio).getTime());
  return {
    abertos: relatos.filter((r) => !r.fim).map(publico),
    historico: relatos.filter((r) => r.fim).slice(0, 20).map(publico),
    sintomas: {
      energia: totais("energia"),
      agua: totais("agua"),
    },
    grafico: graficoDoLocal(relatos),
  };
}

async function registrarRelato(dados) {
  const local = normalizarLocalComunidade(dados || {});
  if (!local) return { status: 400, erro: "Informe um município do Paraná e a rua ou o bairro." };
  const servico = dados.servico === "agua" ? "agua" : dados.servico === "energia" ? "energia" : null;
  if (!servico) return { status: 400, erro: "Informe o serviço (energia ou água)." };
  const acao = dados.acao === "voltou" ? "voltou" : dados.acao === "sem" ? "sem" : null;
  if (!acao) return { status: 400, erro: "Ação inválida." };
  const dispositivo = normalizarDispositivo(dados.dispositivo);

  await completarRua(local);
  const com = lerComunidade();
  anexarReferencia(com, local);
  const aberto = com.relatos.find((r) => r.local === local.chave && r.servico === servico && !r.fim);
  const agora = new Date().toISOString();

  if (acao === "sem") {
    if (aberto) return { status: 200, corpo: { ok: true, jaRegistrado: true, relato: relatoPublico(aberto, dispositivo) } };
    const relato = { id: crypto.randomUUID(), local: local.chave, servico, inicio: agora, fim: null, votos: { cima: [], baixo: [] } };
    com.relatos.push(relato);
    // Uma nova falha recomeça a votação de sintomas deste serviço.
    delete com.sintomas[`${local.chave}|${servico}`];
    // Limita o arquivo: mantém os 2000 relatos mais recentes.
    if (com.relatos.length > 2000) {
      com.relatos.sort((a, b) => new Date(b.inicio).getTime() - new Date(a.inicio).getTime());
      com.relatos = com.relatos.slice(0, 2000);
    }
    gravarComunidade(com);
    return { status: 201, corpo: { ok: true, relato: relatoPublico(relato, dispositivo) } };
  }

  if (!aberto) {
    // Permite avisar que voltou mesmo sem relato anterior (ex.: falha divulgada só pela Copel/Sanepar).
    let inicio = agora;
    if (dados.inicio) {
      const t = new Date(dados.inicio).getTime();
      const agoraMs = Date.now();
      if (Number.isFinite(t) && t <= agoraMs && t >= agoraMs - 7 * 86400000) inicio = new Date(t).toISOString();
    }
    // Cada falha gera um único registro no histórico; cada dispositivo só pode avisar "voltou" uma vez.
    const inicioMs = new Date(inicio).getTime();
    const recente = com.relatos.find((r) => {
      if (r.local !== local.chave || r.servico !== servico || !r.fim || !Array.isArray(r.voltouPor)) return false;
      const rInicio = new Date(r.inicio).getTime();
      const rFim = new Date(r.fim).getTime();
      return r.inicio === inicio || Math.abs(Date.now() - rFim) < 2 * 3600000 || (inicioMs >= rInicio && inicioMs <= rFim);
    });
    if (recente) {
      if (!recente.voltouPor.includes(dispositivo)) {
        recente.voltouPor.push(dispositivo);
        gravarComunidade(com);
      }
      return { status: 200, corpo: { ok: true, jaRegistrado: true, relato: relatoPublico(recente, dispositivo) } };
    }
    const relato = {
      id: crypto.randomUUID(),
      local: local.chave,
      servico,
      inicio,
      fim: agora,
      votos: { cima: [], baixo: [] },
      voltouPor: [dispositivo],
    };
    com.relatos.push(relato);
    if (com.relatos.length > 2000) {
      com.relatos.sort((a, b) => new Date(b.inicio).getTime() - new Date(a.inicio).getTime());
      com.relatos = com.relatos.slice(0, 2000);
    }
    gravarComunidade(com);
    return { status: 201, corpo: { ok: true, relato: relatoPublico(relato, dispositivo) } };
  }
  aberto.voltouPor = Array.isArray(aberto.voltouPor) ? aberto.voltouPor : [];
  if (aberto.voltouPor.includes(dispositivo)) {
    return { status: 200, corpo: { ok: true, jaRegistrado: true, relato: relatoPublico(aberto, dispositivo) } };
  }
  aberto.voltouPor.push(dispositivo);
  aberto.fim = agora;
  gravarComunidade(com);
  return { status: 200, corpo: { ok: true, relato: relatoPublico(aberto, dispositivo) } };
}

function votarRelato(dados) {
  const id = String(dados.relatoId || "");
  const voto = dados.voto === "baixo" ? "baixo" : dados.voto === "cima" ? "cima" : null;
  if (!voto) return { status: 400, erro: "Voto inválido." };
  const dispositivo = normalizarDispositivo(dados.dispositivo);
  const com = lerComunidade();
  const relato = com.relatos.find((r) => r.id === id);
  if (!relato) return { status: 404, erro: "Relato não encontrado." };
  relato.votos = relato.votos || { cima: [], baixo: [] };
  relato.votos.cima = Array.isArray(relato.votos.cima) ? relato.votos.cima : [];
  relato.votos.baixo = Array.isArray(relato.votos.baixo) ? relato.votos.baixo : [];
  const jaTinha = relato.votos[voto].includes(dispositivo);
  relato.votos.cima = relato.votos.cima.filter((d) => d !== dispositivo);
  relato.votos.baixo = relato.votos.baixo.filter((d) => d !== dispositivo);
  if (!jaTinha) relato.votos[voto].push(dispositivo);
  if (relato.votos[voto].length > 5000) relato.votos[voto] = relato.votos[voto].slice(-5000);
  gravarComunidade(com);
  return {
    status: 200,
    corpo: {
      ok: true,
      votosCima: relato.votos.cima.length,
      votosBaixo: relato.votos.baixo.length,
      meuVoto: jaTinha ? null : voto,
    },
  };
}

async function votarSintoma(dados) {
  const local = normalizarLocalComunidade(dados || {});
  if (!local) return { status: 400, erro: "Informe um município do Paraná e a rua ou o bairro." };
  const servico = dados.servico === "agua" ? "agua" : dados.servico === "energia" ? "energia" : null;
  if (!servico) return { status: 400, erro: "Informe o serviço (energia ou água)." };
  const sintoma = String(dados.sintoma || "");
  if (!SINTOMAS[servico].includes(sintoma)) return { status: 400, erro: "Sintoma inválido." };
  const dispositivo = normalizarDispositivo(dados.dispositivo);

  await completarRua(local);
  const com = lerComunidade();
  anexarReferencia(com, local);
  const chaveServico = `${local.chave}|${servico}`;
  com.sintomas[chaveServico] = com.sintomas[chaveServico] || {};
  const atuais = Array.isArray(com.sintomas[chaveServico][sintoma]) ? com.sintomas[chaveServico][sintoma] : [];
  const tinha = atuais.includes(dispositivo);
  let novos = atuais.filter((d) => d !== dispositivo);
  if (!tinha) novos.push(dispositivo);
  if (novos.length > 5000) novos = novos.slice(-5000);
  com.sintomas[chaveServico][sintoma] = novos;
  if (!tinha) com.atualizacoes[chaveServico + "|" + sintoma] = Date.now();
  if (!novos.length) delete com.atualizacoes[chaveServico + "|" + sintoma];
  gravarComunidade(com);
  return { status: 200, corpo: { ok: true, sintomas: sintomasDoLocal(com, local.chave, servico, dispositivo) } };
}

/* ------------------------------ Arquivos -------------------------------- */

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".png": "image/png",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

function servirArquivo(res, relativo) {
  const caminho = path.resolve(DIST_DIR, `.${path.sep}${relativo}`);
  if (!caminho.startsWith(DIST_DIR + path.sep)) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" }).end("Proibido");
    return;
  }
  fs.readFile(caminho, (erro, conteudo) => {
    if (erro) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Não encontrado");
      return;
    }
    const ext = path.extname(caminho);
    const cache = relativo.startsWith("assets/") ? "public, max-age=31536000, immutable" : "no-cache";
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream", "Cache-Control": cache });
    res.end(conteudo);
  });
}

/* -------------------------------- Servidor ------------------------------- */

// Limites por cliente no túnel. Não confiar no cabeçalho da CDN em execução local.
const limites = new Map();
function excedeuLimite(req, rota) {
  const ip = req.headers["cf-connecting-ip"] || req.socket.remoteAddress;
  const cadastro = req.method === "POST" && rota === "/api/inscricoes";
  const limite = cadastro ? 5 : req.method === "POST" ? 40 : 180;
  const chave = limite + "|" + ip;
  const agora = Date.now();
  let janela = limites.get(chave);
  if (!janela || janela.ate <= agora) {
    janela = { ate: agora + (cadastro ? 900000 : 60000), total: 0 };
    limites.set(chave, janela);
    if (limites.size > 20000) limites.delete(limites.keys().next().value);
  }
  return ++janela.total > limite;
}

const servidor = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const rota = url.pathname;
    if (process.env.CAIUAI_TUNNEL === "1") {
      if (req.headers["x-forwarded-proto"] === "http") {
        res.writeHead(308, { Location: publicUrl() + rota + url.search, "Cache-Control": "no-store" });
        return res.end();
      }
      res.setHeader("Strict-Transport-Security", "max-age=31536000");
    }
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("X-Frame-Options", "DENY");
    if (process.env.CAIUAI_TUNNEL === "1" && rota.startsWith("/api/")) {
      if (excedeuLimite(req, rota)) return responderJson(res, 429, { erro: "Muitas solicitações. Aguarde e tente novamente." });
      if (req.method === "POST" && req.headers.origin && req.headers.origin !== publicUrl())
        return responderJson(res, 403, { erro: "Origem inválida." });
    }

    if (req.method === "GET" && rota === "/api/municipios") {
      return responderJson(res, 200, { municipios: buscarMunicipios(url.searchParams.get("q")) });
    }

    if (req.method === "GET" && rota === "/api/locais") {
      const q = (url.searchParams.get("q") || "").trim().slice(0, 90);
      return responderJson(res, 200, await buscarLocais(q));
    }

    if (req.method === "GET" && rota === "/api/ruas") {
      const q = (url.searchParams.get("q") || "").trim();
      const municipio = acharMunicipio(url.searchParams.get("municipio") || "");
      if (!municipio) return responderJson(res, 400, { erro: "Escolha um município do Paraná." });
      if (q.length < 2) return responderJson(res, 200, { ruas: [] });
      try {
        const lista = await sugestoesEsri(q.slice(0, 90), municipio);
        const vistos = new Set();
        const ruas = [];
        for (const s of lista) {
          const rua = s.texto.split(",")[0].trim();
          const chave = compacto(rua);
          if (vistos.has(chave)) continue;
          vistos.add(chave);
          ruas.push({ rua, texto: s.texto, magicKey: s.magicKey });
        }
        return responderJson(res, 200, { ruas });
      } catch (_) {
        return responderJson(res, 502, {
          erro: "O serviço de busca de endereços não respondeu. Tente novamente em instantes.",
        });
      }
    }

    if (req.method === "GET" && rota === "/api/bairros") {
      const municipio = acharMunicipio(url.searchParams.get("municipio") || "");
      if (!municipio) return responderJson(res, 400, { erro: "Escolha um município do Paraná." });
      const vistos = new Set();
      const bairros = [];
      for (const b of municipio.bairros) {
        const chave = compacto(b.bairro);
        if (vistos.has(chave)) continue;
        vistos.add(chave);
        bairros.push({ nome: b.bairro, lat: b.lat, lon: b.lon });
      }
      bairros.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
      return responderJson(res, 200, { bairros });
    }

    if (req.method === "GET" && rota === "/api/localizacao") {
      const lat = Number(url.searchParams.get("lat"));
      const lon = Number(url.searchParams.get("lon"));
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
        return responderJson(res, 400, { erro: "Coordenadas inválidas." });
      }
      return responderJson(res, 200, await localizacao(lat, lon));
    }

    if (req.method === "GET" && rota === "/api/situacao") {
      const municipio = acharMunicipio(url.searchParams.get("municipio") || "");
      if (!municipio) return responderJson(res, 400, { erro: "Escolha um município do Paraná." });

      const pontos = normalizarPontos(url.searchParams.get("pts") || "");

      const geocodificada = !pontos.length;
      let rua = (url.searchParams.get("rua") || "").slice(0, 120) || null;
      if (!pontos.length) {
        const texto = (url.searchParams.get("texto") || "").slice(0, 180).trim();
        if (!texto) return responderJson(res, 400, { erro: "Informe a rua ou sua localização." });
        let geo = null;
        try {
          geo = await geocodificarEsri(texto, url.searchParams.get("magicKey") || null, municipio);
        } catch (_) {
          return responderJson(res, 502, {
            erro: "O serviço de busca de endereços não respondeu. Tente novamente em instantes.",
          });
        }
        if (!geo) {
          return responderJson(res, 404, {
            erro: `Não encontrei essa rua em ${municipio.nome}. Confira o nome ou use o botão "Usar minha localização".`,
          });
        }
        pontos.push(...geo.pontos);
        if (!rua) rua = geo.rua;
      }

      const bairroInformado = (url.searchParams.get("bairro") || "").trim().slice(0, 80) || null;
      if (!bairroInformado) lembrarRua(municipio, rua, pontos, geocodificada);
      const resultado = await situacao(municipio, pontos, bairroInformado);
      return responderJson(res, 200, { rua, ...resultado });
    }

    if (req.method === "GET" && rota === "/api/mapa") {
      const m = acharMunicipio(url.searchParams.get("municipio"));
      return m ? responderJson(res, 200, mapaMunicipio(m)) : responderJson(res, 400, { erro: "Município inválido." });
    }

    if (req.method === "GET" && rota === "/api/comunidade") {
      const local = normalizarLocalComunidade({
        tipoLocal: url.searchParams.get("tipoLocal"),
        municipio: url.searchParams.get("municipio"),
        nome: url.searchParams.get("nome"),
      });
      if (!local) return responderJson(res, 400, { erro: "Informe um município do Paraná e a rua ou o bairro." });
      const dispositivo = normalizarDispositivo(url.searchParams.get("dispositivo"));
      return responderJson(res, 200, comunidadeDoLocal(local, dispositivo));
    }

    if (req.method === "POST" && rota === "/api/comunidade/relato") {
      let dados;
      try {
        dados = await lerCorpoJson(req);
      } catch (_) {
        return responderJson(res, 400, { erro: "Dados inválidos." });
      }
      const r = await registrarRelato(dados || {});
      return responderJson(res, r.erro ? r.status : r.status, r.erro ? { erro: r.erro } : r.corpo);
    }

    if (req.method === "POST" && rota === "/api/comunidade/voto") {
      let dados;
      try {
        dados = await lerCorpoJson(req);
      } catch (_) {
        return responderJson(res, 400, { erro: "Dados inválidos." });
      }
      const r = votarRelato(dados || {});
      return responderJson(res, r.status, r.erro ? { erro: r.erro } : r.corpo);
    }

    if (req.method === "POST" && rota === "/api/comunidade/sintoma") {
      let dados;
      try {
        dados = await lerCorpoJson(req);
      } catch (_) {
        return responderJson(res, 400, { erro: "Dados inválidos." });
      }
      const r = await votarSintoma(dados || {});
      return responderJson(res, r.status, r.erro ? { erro: r.erro } : r.corpo);
    }

    if (rota === "/api/inscricoes/meus") {
      const dono = controle(req, res);
      if (req.method === "GET") return responderJson(res, 200, { canais: meusAvisos(lerInscricoes(), dono) });
      if (req.method !== "POST" || req.headers["content-type"]?.split(";")[0] !== "application/json" ||
          req.headers["sec-fetch-site"] === "cross-site") return responderJson(res, 403, { erro: "Solicitação inválida." });
      const dados = await lerCorpoJson(req).catch(() => null);
      if (dados?.acao === "copiar") {
        const r = await copiarAvisos(dados, dono);
        return responderJson(res, r.status, r.erro ? { erro: r.erro } : r.corpo);
      }
      const canais = dados && alterarAvisos(dados, dono);
      return canais ? responderJson(res, 200, canais) : responderJson(res, 400, { erro: "Local inválido." });
    }

    if (req.method === "GET" && rota === "/api/inscricoes/config") {
      if (cadastroNoSitePublico()) {
        return responderJson(res, 200, { emailConfigurado: false, whatsappConfigurado: false, sitePublico: publicUrl() });
      }
      return responderJson(res, 200, { emailConfigurado: emailConfigurado(), whatsappConfigurado: whatsappConfigurado() });
    }

    if (req.method === "POST" && rota === "/api/inscricoes") {
      if (cadastroNoSitePublico()) {
        return responderJson(res, 409, { erro: "Solicite os avisos diretamente em caiuai.guilhermeh.me." });
      }
      let dados;
      try {
        dados = await lerCorpoJson(req);
      } catch (_) {
        return responderJson(res, 400, { erro: "Dados inválidos." });
      }
      const r = await criarInscricao(dados || {}, controle(req, res));
      if (r.erro) return responderJson(res, r.status, { erro: r.erro });
      return responderJson(res, r.status, r.corpo);
    }

    if (["GET", "POST"].includes(req.method) && ["/api/inscricoes/confirmar", "/api/inscricoes/cancelar"].includes(rota)) {
      return gerenciarCanal(req, res, url, rota.endsWith("/confirmar"));
    }

    if (req.method === "GET" || req.method === "HEAD") {
      if (!fs.existsSync(path.join(DIST_DIR, "index.html"))) {
        res.writeHead(503, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Front-end não compilado. Rode: npm run build");
        return;
      }
      const temExtensao = path.extname(rota) !== "";
      if (rota !== "/" && temExtensao && !rota.startsWith("/api/")) {
        return servirArquivo(res, rota.slice(1));
      }
      // Rotas da SPA (e "/") servem o index.html
      return servirArquivo(res, "index.html");
    }

    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Não encontrado");
  } catch (_) {
    responderJson(res, 500, { erro: "Erro interno. Tente novamente." });
  }
});

export { servidor };
if (import.meta.main ?? (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))) {
  setInterval(() => {
    verificarInscricoes().catch(() => console.error("[avisos] Falha ao processar as inscrições."));
  }, intervaloMonitor());
  
  servidor.listen(PORT, HOST, () => {
    atualizarReferenciasAntigas().catch(() => console.warn("Falha ao atualizar bairros postais."));
    console.log(`caiuai em http://${HOST}:${PORT}`);
    console.log(
      `Avisos por e-mail: ${emailConfigurado() ? "configurado" : "não configurado"} | WhatsApp (Evolution API): ${whatsappConfigurado() ? "configurado" : "não configurado"}`,
    );
  });
}
