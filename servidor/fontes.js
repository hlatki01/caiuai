// Leitura das fontes oficiais. Aqui só se busca e se traduz; quem decide o que mudou é coleta.js.
import { acharMunicipio, limparBairro, UA_NAVEGADOR, UA_NOOS } from "./enderecos.js";
import { buscarJson } from "./util.js";

const COPEL_URL = "https://cdn.copel.com/aneel-informacoes/api/portal/mapa_poligonos_data";
const SANEPAR_URL = "https://server.sanepar.com.br/server/rest/services/Agua/manobras_site/MapServer/0/query";
const SANEPAR_REFERER = "https://portal.sanepar.com.br/paradasprogramadas/";

export const SITUACAO_AGUA = {
  1: "Manutenção prevista",
  2: "Manutenção em execução",
  3: "Abastecimento em normalização",
  4: "Abastecimento normalizado",
};

// A API da Copel informa os horários em UTC-6. Converte para ISO (UTC).
export function horaCopelParaIso(texto) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(String(texto || ""));
  if (!m) return null;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] + 6, +m[5], +(m[6] || 0))).toISOString();
}

// A Sanepar envia "dd/mm/aaaa hh:mm" em Brasília (UTC-3, sem horário de verão) ou milissegundos.
export function horaSaneparParaIso(valor) {
  if (typeof valor === "number") return new Date(valor).toISOString();
  const m = /^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})/.exec(String(valor || "").trim());
  return m ? new Date(Date.UTC(+m[3], +m[2] - 1, +m[1], +m[4] + 3, +m[5])).toISOString() : null;
}

/** Interrupções de energia de todo o estado, uma por ocorrência e bairro, somando os consumidores dos pontos. */
export async function lerCopel() {
  const dados = await buscarJson(COPEL_URL, { cabecalhos: { "User-Agent": UA_NOOS }, timeout: 20000 });
  if (!Array.isArray(dados.ocorrencias)) throw new Error("Resposta inesperada da Copel");
  const agrupadas = new Map();
  for (const o of dados.ocorrencias) {
    const municipio = acharMunicipio(o?.municipio);
    if (!municipio || o.id_ocorrencia == null) continue;
    const bairro = limparBairro(o.bairro);
    const chave = `${o.id_ocorrencia}|${municipio.nome}|${bairro}`;
    let item = agrupadas.get(chave);
    if (!item) {
      item = {
        codigo: String(o.id_ocorrencia), municipio: municipio.nome, bairro, pontos: [], consumidores: 0,
        inicio: horaCopelParaIso(o.data_inicio), previsao: horaCopelParaIso(o.previsao_restabelecimento),
        equipe: o.status_equipe || null, programada: !!o.eh_programada, situacao: null, motivo: null,
      };
      agrupadas.set(chave, item);
    }
    item.consumidores += Number(o.qtd_consumidores) || 0;
    if (Number.isFinite(o.latitude) && Number.isFinite(o.longitude)) item.pontos.push([o.latitude, o.longitude]);
  }
  return [...agrupadas.values()];
}

/** Paradas de água que atingem os pontos. A Sanepar não libera a consulta do estado inteiro. */
export async function lerSanepar(pontos) {
  const qs = new URLSearchParams({
    geometry: JSON.stringify({ points: pontos.map(([lat, lon]) => [lon, lat]) }),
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
  const paradas = new Map();
  for (const a of dados.features.map(f => f.attributes || {})) {
    if (a.man_situacao === 4) continue;
    const parada = {
      situacao: a.man_situacao,
      situacaoTexto: SITUACAO_AGUA[a.man_situacao] || "Interrupção registrada",
      motivo: a.man_motivo || null,
      inicio: horaSaneparParaIso(a.man_previsao_inicio),
      fim: horaSaneparParaIso(a.man_previsao_fim),
      normalizacao: horaSaneparParaIso(a.man_normalizacao_previsao),
    };
    // Polígonos sobrepostos repetem a mesma parada com protocolos diferentes.
    // A situação e a previsão mudam durante a parada, então ficam fora do código.
    const codigo = [parada.motivo, parada.inicio].join("|");
    const igual = paradas.get(codigo);
    if (!igual || parada.situacao === 2) paradas.set(codigo, { codigo, ...parada });
  }
  return [...paradas.values()];
}
