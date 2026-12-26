import fs from "node:fs";
import path from "node:path";
import { buscarJson, compacto, distanciaMetros, normalizar, slug } from "./util.js";

export const UA_NOOS = "LuzAguaPR/2.0 (consulta cidada; Parana)";
export const UA_NAVEGADOR =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const PHOTON_REVERSE = "https://photon.komoot.io/reverse";
const ESRI_BASE = "https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer";
const ESRI_EXTENT_PR = "-54.7,-26.8,-48.0,-22.4";
const ESRI_LOCAL_PR = "-51.0,-24.5";
export const TIPO_LOGRADOURO =
  /^(rua|avenida|av\.?|travessa|alameda|rodovia|estrada|praça|praca|largo|via|linha|servidão|servidao|beco|passagem|acesso|contorno|ramal|colônia|colonia|núcleo|nucleo)\b/i;


const MUNICIPIOS_BRUTO = JSON.parse(fs.readFileSync(path.resolve("data/municipios_pr.json"), "utf8"));
export const MUNICIPIOS = MUNICIPIOS_BRUTO.map((m) => ({
  nome: m.n,
  slug: slug(m.n),
  norm: normalizar(m.n),
  compacto: compacto(m.n),
  lat: m.lat,
  lon: m.lon,
  pop: m.pop || 0,
  bairros: (m.b || []).map(([bairro, lat, lon]) => ({ bairro, lat, lon })),
}));
const MUNICIPIOS_POR_NOME = new Map(MUNICIPIOS.map((m) => [m.norm, m]));

export function acharMunicipio(nome) {
  if (!nome) return null;
  const n = normalizar(nome);
  return MUNICIPIOS_POR_NOME.get(n) || MUNICIPIOS.find((m) => m.compacto === compacto(nome)) || null;
}

export const municipioPorSlug = s => MUNICIPIOS.find(m => m.slug === s) ?? null;
export const bairroPorSlug = (m, s) => m.bairros.find(b => slug(b.bairro) === s) ?? null;

/** Corrige nomes de bairro inconsistentes da base da Copel (ex.: "JUVEVE0521", "INVALIDO INATIVO"). */
export function limparBairro(nome) {
  const texto = String(nome || "").trim();
  if (!texto || /INVALID|INATIVO|TESTE|SEM ?BAIRRO/i.test(texto)) return "Bairro não informado";
  const limpo = texto.replace(/\d{3,}$/, "").trim();
  return limpo || "Bairro não informado";
}

export function bairroAproximado(municipio, pontos) {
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
export function normalizarPontos(bruto) {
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


const cacheSugestoesEsri = new Map();

/** Verifica se o texto do Esri pertence ao município informado (ex.: "Rua X, Irati, Paraná, 84500, BRA"). */
function pertenceAoCidade(texto, municipio) {
  const partes = String(texto || "").split(",").map((p) => normalizar(p));
  const temEstado = partes.some((p) => p === "PARANA");
  const temCidade = partes.some((p) => compacto(p) === municipio.compacto);
  return temEstado && temCidade;
}

export async function sugestoesEsri(q, municipio) {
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

export async function buscarLocais(consulta) {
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

export async function geocodificarEsri(texto, magicKey, municipio) {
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

export function buscarMunicipios(q) {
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

export async function localizacao(lat, lon) {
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
