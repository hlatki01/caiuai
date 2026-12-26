// Leitura das fontes oficiais. Aqui só se busca e se traduz; quem decide o que mudou é coleta.js.
import { CODIGO_COCEL } from "./distribuidoras.js";
import { acharMunicipio, limparBairro, UA_NAVEGADOR, UA_NOOS } from "./enderecos.js";
import { buscarJson } from "./util.js";

const COPEL_URL = "https://cdn.copel.com/aneel-informacoes/api/portal/mapa_poligonos_data";
// Endereço que o "Mapa de Interrupções" do site da Cocel abre para qualquer visitante.
const COCEL_URL = "https://apienergyview.useallcloud.com.br/dados?token=0ec1e3c0-918b-4af3-ade9-5af41a8a864d";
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

// Sanepar e Cocel enviam "dd/mm/aaaa hh:mm" em Brasília (UTC-3, sem horário de verão); a Sanepar também usa milissegundos.
export function horaDeBrasiliaParaIso(valor) {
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

/** Interrupções da Cocel (Campo Largo e divisas), por bairro e sem coordenadas. */
export async function lerCocel() {
  const dados = await buscarJson(COCEL_URL, { cabecalhos: { "User-Agent": UA_NOOS }, timeout: 20000 });
  if (!Array.isArray(dados.Ocorrencias)) throw new Error("Resposta inesperada da Cocel");
  // A Aneel exige atualização a cada 30 minutos: painel parado não prova que está tudo normal.
  const em = Date.parse(horaDeBrasiliaParaIso(dados.DataUltimaAtualizacao));
  if (!(Date.now() - em < 2 * 3600000)) throw new Error("Painel da Cocel desatualizado");
  return dados.Ocorrencias.flatMap(o => {
    const municipio = acharMunicipio(o?.Municipio);
    // Com 0 consumidores, a própria Cocel não conta ninguém sem energia.
    if (!municipio || !o.NumeroOcorrencia || !(Number(o.Consumidores) > 0)) return [];
    return [{
      codigo: CODIGO_COCEL + o.NumeroOcorrencia, municipio: municipio.nome, bairro: limparBairro(o.Bairro).toUpperCase(), pontos: [],
      consumidores: Number(o.Consumidores), inicio: horaDeBrasiliaParaIso(o.DataSolicitacao), previsao: null,
      equipe: o.Status || null, programada: o.Tipo === "Programada", situacao: null, motivo: null,
    }];
  });
}

/** A Sanepar entrega 20 registros por vez. Passar deste número de páginas indica resposta que não termina. */
const PAGINAS_SANEPAR = 25;

/** Paradas de água dentro da caixa "xmin,ymin,xmax,ymax", com a área afetada. */
export async function lerSanepar(caixa) {
  const qs = new URLSearchParams({
    geometry: caixa,
    geometryType: "esriGeometryEnvelope",
    inSR: "4326",
    outSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    outFields: "*",
    returnGeometry: "true",
    geometryPrecision: "5",
    maxAllowableOffset: "0.0001",
    orderByFields: "objectid",
    f: "json",
  });
  const registros = [];
  for (let pagina = 1, mais = true; mais; pagina++) {
    if (pagina > PAGINAS_SANEPAR) throw new Error("Resposta incompleta da Sanepar");
    qs.set("resultOffset", registros.length);
    const dados = await buscarJson(`${SANEPAR_URL}?${qs}`, { cabecalhos: { "User-Agent": UA_NAVEGADOR, Referer: SANEPAR_REFERER }, timeout: 20000 });
    if (dados.error) throw new Error(dados.error.message || "Erro da Sanepar");
    if (!Array.isArray(dados.features)) throw new Error("Resposta inesperada da Sanepar");
    registros.push(...dados.features);
    mais = !!dados.exceededTransferLimit && dados.features.length > 0;
  }
  const paradas = new Map();
  for (const { attributes: a = {}, geometry } of registros) {
    if (a.man_situacao === 4 || !geometry?.rings?.length) continue;
    const parada = {
      situacao: a.man_situacao,
      situacaoTexto: SITUACAO_AGUA[a.man_situacao] || "Interrupção registrada",
      motivo: a.man_motivo || null,
      inicio: horaDeBrasiliaParaIso(a.man_previsao_inicio),
      fim: horaDeBrasiliaParaIso(a.man_previsao_fim),
      normalizacao: horaDeBrasiliaParaIso(a.man_normalizacao_previsao),
    };
    // Polígonos sobrepostos repetem a mesma parada com protocolos diferentes.
    // A situação e a previsão mudam durante a parada, então ficam fora do código.
    const codigo = [parada.motivo, parada.inicio].join("|");
    const igual = paradas.get(codigo);
    const area = [...igual?.area ?? [], geometry.rings];
    paradas.set(codigo, !igual || parada.situacao === 2 ? { codigo, ...parada, area } : { ...igual, area });
  }
  return [...paradas.values()];
}
