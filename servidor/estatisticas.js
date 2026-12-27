// Histórico oficial de um endereço ou cidade, limitado ao que foi realmente monitorado.
import { consulta } from "./banco.js";
import { atinge, atingeAgua } from "./coleta.js";
import { distribuidora, SEM_SANEPAR } from "./distribuidoras.js";

const DIA = 86400000;
const TZ = "America/Sao_Paulo";
const ms = v => new Date(v).getTime();

/** Une períodos sobrepostos, já cortados entre `de` e `ate`. */
export function unir(periodos, de = -Infinity, ate = Infinity) {
  const lista = periodos.map(([a, b]) => [Math.max(a, de), Math.min(b, ate)]).filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  const unidos = [];
  for (const p of lista) {
    const ultimo = unidos.at(-1);
    if (ultimo && p[0] <= ultimo[1]) ultimo[1] = Math.max(ultimo[1], p[1]);
    else unidos.push([...p]);
  }
  return unidos;
}
/** Tempo comum entre duas listas de períodos já unidas. */
export function sobreposicao(a, b) {
  let total = 0;
  for (const [i, f] of a) for (const [x, y] of b) total += Math.max(0, Math.min(f, y) - Math.max(i, x));
  return total;
}
export const soma = periodos => periodos.reduce((t, [a, b]) => t + b - a, 0);

const fmtPartes = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", weekday: "short", hour12: false });
const SEMANA = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export function partesLocais(data) {
  const p = Object.fromEntries(fmtPartes.formatToParts(data).map(x => [x.type, x.value]));
  return { dia: `${p.year}-${p.month}-${p.day}`, mes: `${p.year}-${p.month}`, hora: Number(p.hour) % 24, semana: SEMANA.indexOf(p.weekday) };
}

/** O que cobre o município: a Copel lê o estado de uma vez; a Cocel e a Sanepar, por cidade. Sem fonte, nada foi monitorado. */
function coberturaDe(servico, municipio) {
  if (servico === "agua") return SEM_SANEPAR.includes(municipio) ? [null, null] : ["sanepar", municipio];
  const empresa = distribuidora(municipio);
  return !empresa ? ["copel", "PR"] : empresa.lida ? ["cocel", municipio] : [null, null];
}
export async function periodosMonitorados(servico, municipio, de, ate) {
  const linhas = await consulta("select inicio, fim from cobertura where fonte = $1 and escopo = $2 and fim > $3 and inicio < $4",
    [...coberturaDe(servico, municipio), new Date(de), new Date(ate)]);
  return unir(linhas.map(l => [ms(l.inicio), ms(l.fim)]), de, ate);
}

const COLUNAS = "o.id, o.servico, o.bairro, o.municipio, o.pontos, o.inicio, o.fim, o.fim_impreciso, o.vista_em, o.vista_ultima, o.previsao, o.programada, o.motivo, o.consumidores_max, o.situacao, o.area";

/** Ocorrências oficiais que atingiram o local no período. Manutenção que ainda não começou fica de fora. */
export async function ocorrenciasDoLocal(servico, local, de, ate) {
  const lista = await consulta(`select ${COLUNAS} from ocorrencias o where servico = $4 and municipio = $3
    and inicio < $2 and coalesce(fim, vista_ultima) > $1 and inicio <= now() order by inicio desc`, [new Date(de), new Date(ate), local.municipio, servico]);
  return lista.filter(o => (servico === "agua" ? atingeAgua(o, local.pontos, local.bairroInformado) : atinge(o, local.municipio, local.pontos, local.bairro)));
}

const duracao = o => ms(o.fim) - ms(o.inicio);
const fimVisto = o => ms(o.fim ?? o.vista_ultima);

/** Indicadores de uma lista de ocorrências. Só entra na conta o tempo dentro da cobertura. */
export function resumir(ocorrencias, monitorado, de, ate) {
  const fora = unir(ocorrencias.map(o => [ms(o.inicio), fimVisto(o)]), de, ate);
  const semServico = sobreposicao(fora, monitorado);
  const tempoMonitorado = soma(monitorado);
  const medidas = ocorrencias.filter(o => o.fim && !o.fim_impreciso).map(duracao);
  return {
    quantidade: ocorrencias.length,
    programadas: ocorrencias.filter(o => o.programada).length,
    mediaMs: medidas.length ? Math.round(medidas.reduce((a, b) => a + b, 0) / medidas.length) : null,
    maiorMs: medidas.length ? Math.max(...medidas) : null,
    semServicoMs: semServico,
    monitoradoMs: tempoMonitorado,
    // Menos de um dia de leitura não permite falar em disponibilidade.
    disponibilidade: tempoMonitorado >= DIA ? 1 - semServico / tempoMonitorado : null,
  };
}

export async function historico(servico, local, de, ate) {
  const tamanho = ate - de;
  const [ocorrencias, monitorado, antes, monitoradoAntes] = await Promise.all([
    ocorrenciasDoLocal(servico, local, de, ate), periodosMonitorados(servico, local.municipio, de, ate),
    ocorrenciasDoLocal(servico, local, de - tamanho, de), periodosMonitorados(servico, local.municipio, de - tamanho, de),
  ]);
  const porHora = Array(24).fill(0);
  const porSemana = Array(7).fill(0);
  const serie = new Map();
  const porMes = tamanho > 95 * DIA;
  for (let t = de; t < ate; t += DIA) {
    const p = partesLocais(new Date(t));
    serie.set(porMes ? p.mes : p.dia, 0);
  }
  serie.set(partesLocais(new Date(ate))[porMes ? "mes" : "dia"], 0);
  for (const o of ocorrencias) {
    const p = partesLocais(o.inicio);
    porHora[p.hora]++;
    porSemana[p.semana]++;
    const chave = porMes ? p.mes : p.dia;
    if (serie.has(chave)) serie.set(chave, serie.get(chave) + 1);
  }
  const resumo = resumir(ocorrencias, monitorado, de, ate);
  const comparavel = soma(monitoradoAntes) >= tamanho * 0.8 && soma(monitorado) >= tamanho * 0.8;
  const lacunas = [];
  let cursor = monitorado[0]?.[0] ?? ate;
  for (const [a, b] of monitorado) {
    if (a > cursor) lacunas.push({ inicio: new Date(cursor).toISOString(), fim: new Date(a).toISOString() });
    cursor = b;
  }
  return {
    ...resumo,
    monitoradoDesde: monitorado.length ? new Date(monitorado[0][0]).toISOString() : null,
    lacunas: lacunas.slice(-20),
    anterior: comparavel ? resumir(antes, monitoradoAntes, de - tamanho, de) : null,
    porHora, porSemana,
    serie: [...serie].map(([rotulo, total]) => ({ rotulo, total })),
    ocorrencias: ocorrencias.slice(0, 50).map(o => ({
      id: o.id, bairro: o.bairro, inicio: o.inicio, fim: o.fim, emAndamento: !o.fim, fimImpreciso: o.fim_impreciso,
      duracaoMs: o.fim ? duracao(o) : null, programada: o.programada, motivo: o.motivo, consumidores: o.consumidores_max,
    })),
  };
}
