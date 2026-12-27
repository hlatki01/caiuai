// Compara cada leitura das fontes com o que está aberto no banco e guarda o histórico.
import { setTimeout as esperar } from "node:timers/promises";
import { consulta, transacao } from "./banco.js";
import { daCocel, distribuidora, empresaDa, ressalvaDaAgua, ressalvaDaEnergia, SEM_SANEPAR } from "./distribuidoras.js";
import { acharMunicipio, bairroAproximado, MUNICIPIOS } from "./enderecos.js";
import { lerCocel, lerCopel, lerSanepar } from "./fontes.js";
import { caixaDe, centroDe, naArea, recortar } from "./malha.js";
import { compacto, distanciaMetros, inteiroDoAmbiente, registrar } from "./util.js";

const MIN = 60_000;
export const INTERVALO_ENERGIA = inteiroDoAmbiente("COLETA_ENERGIA_MS", 2 * MIN, 500);
export const INTERVALO_AGUA = inteiroDoAmbiente("COLETA_AGUA_MS", 10 * MIN, 500);
/** Depois disso, uma leitura é tratada como desatualizada. */
const VALIDADE_ENERGIA = Math.max(10 * MIN, 3 * INTERVALO_ENERGIA);
const RAIO_METROS = 600;
/**
 * A Copel tira e devolve a mesma ocorrência enquanto atualiza os bairros. Em 26/12/2026, 32 de 36 voltaram em até 15 minutos.
 * Só depois desse prazo a ausência vale como retorno do serviço.
 */
const prazoDeAusencia = () => inteiroDoAmbiente("PRAZO_AUSENCIA_MS", 15 * MIN, 0);
/** Se ainda assim ela voltar neste prazo, é a mesma ocorrência, e não uma nova. */
const REABERTURA = "2 hours";

/* ---------------------------- Estado das fontes --------------------------- */

async function anotarLeitura(fonte, inicio, erro) {
  await consulta(`
    insert into fontes (fonte, ultima_ok, ultima_tentativa, falhas_seguidas, duracao_ms, erro)
    values ($1, case when $3::text is null then now() end, now(), case when $3::text is null then 0 else 1 end, $2, $3)
    on conflict (fonte) do update set ultima_tentativa = now(), duracao_ms = $2, erro = $3,
      ultima_ok = coalesce(excluded.ultima_ok, fontes.ultima_ok),
      falhas_seguidas = case when $3::text is null then 0 else fontes.falhas_seguidas + 1 end`,
  [fonte, Date.now() - inicio, erro ? String(erro.message).slice(0, 200) : null]);
}

/** Estende o período monitorado, ou abre outro se houve lacuna maior que três intervalos. */
async function anotarCobertura(q, fonte, escopo, agora, intervalo) {
  const estendida = await q(`
    update cobertura set fim = $3 where fonte = $1 and escopo = $2 and fim >= $4
      and inicio = (select max(inicio) from cobertura where fonte = $1 and escopo = $2) returning 1`,
  [fonte, escopo, agora, new Date(agora - 3 * intervalo)]);
  if (!estendida.length) {
    await q("insert into cobertura (fonte, escopo, inicio, fim) values ($1, $2, $3, $3) on conflict do nothing", [fonte, escopo, agora]);
  }
}

/* ------------------------------- Comparação ------------------------------- */

const tempo = v => (v ? new Date(v).getTime() : null);
const iso = v => (v ? new Date(v).toISOString() : null);
const chaveDe = o => `${o.codigo}|${o.municipio}|${o.bairro}`;

const emJson = v => (v ? JSON.stringify(v) : null);

async function abrir(q, servico, item, agora) {
  const [linha] = await q(`
    insert into ocorrencias (servico, codigo, municipio, bairro, pontos, consumidores, consumidores_max, inicio, previsao,
      equipe, programada, situacao, motivo, vista_em, vista_ultima, area)
    values ($1, $2, $3, $4, $5, $6, $6, $7, $8, $9, $10, $11, $12, $13, $13, $14)
    on conflict (servico, codigo, municipio, bairro) where fim is null do update set vista_ultima = $13, ausente_desde = null
    returning id, (xmax = 0) as nova`,
  [servico, item.codigo, item.municipio, item.bairro, JSON.stringify(item.pontos ?? []), item.consumidores ?? null,
    item.inicio ?? agora, item.previsao, item.equipe ?? null, !!item.programada, item.situacao, item.motivo, agora, emJson(item.area)]);
  if (linha.nova) {
    await q("insert into ocorrencia_eventos (ocorrencia_id, em, tipo, para) values ($1, $2, 'registrada', $3)",
      [linha.id, agora, item.previsao]);
  }
  return linha.id;
}

/** Atualiza uma ocorrência aberta e registra o que mudou na linha do tempo. */
async function atualizar(q, aberta, item, agora) {
  const mudancas = [];
  if (tempo(aberta.previsao) !== tempo(item.previsao)) mudancas.push(["previsao", iso(aberta.previsao), iso(item.previsao)]);
  if (item.equipe !== undefined && (aberta.equipe ?? null) !== (item.equipe ?? null)) mudancas.push(["equipe", aberta.equipe, item.equipe]);
  if ((aberta.situacao ?? null) !== (item.situacao ?? null)) mudancas.push(["situacao", aberta.situacao, item.situacao]);
  const diferenca = Math.abs((item.consumidores ?? 0) - (aberta.consumidores ?? 0));
  if (diferenca >= 10 && diferenca >= (aberta.consumidores ?? 0) * 0.2) {
    mudancas.push(["consumidores", aberta.consumidores, item.consumidores]);
  }
  if (!mudancas.length && !diferenca && emJson(aberta.area) === emJson(item.area)) return;
  await q(`update ocorrencias set previsao = $2, equipe = $3, situacao = $4, consumidores = $5, pontos = $6, area = $7,
    consumidores_max = greatest(consumidores_max, $5) where id = $1`,
  [aberta.id, item.previsao, item.equipe ?? null, item.situacao, item.consumidores ?? null, JSON.stringify(item.pontos ?? []), emJson(item.area)]);
  for (const [tipo, de, para] of mudancas) {
    await q("insert into ocorrencia_eventos (ocorrencia_id, em, tipo, de, para) values ($1, $2, $3, $4, $5)",
      [aberta.id, agora, tipo, de ?? null, para ?? null]);
  }
}

/** Encerra as ocorrências. Se houve lacuna antes da ausência, a duração não é confiável. */
async function encerrar(q, ids, intervalo, impreciso = false) {
  if (!ids.length) return;
  await q(`
    with fechadas as (
      update ocorrencias set fim = coalesce(ausente_desde, vista_ultima),
        fim_impreciso = $3 or coalesce(ausente_desde, vista_ultima) - vista_ultima > make_interval(secs => $2)
      where id = any($1) and fim is null returning id, fim)
    insert into ocorrencia_eventos (ocorrencia_id, em, tipo) select id, fim, 'encerrada' from fechadas`,
  [ids, (3 * intervalo) / 1000, impreciso]);
}

/* --------------------------------- Energia -------------------------------- */

const FONTES_ENERGIA = { copel: { ler: lerCopel, escopo: "PR" }, cocel: { ler: lerCocel, escopo: "Campo Largo" } };
let energia = { em: {}, lista: [] };

async function carregarEnergia() {
  const lista = await consulta("select * from ocorrencias where servico = 'energia' and fim is null");
  const fontes = await consulta("select fonte, ultima_ok from fontes");
  energia = { em: Object.fromEntries(fontes.map(f => [f.fonte, f.ultima_ok])), lista };
}

/** Lê as duas empresas. Vale a resposta da Copel: sem ela, a rodada não autoriza conclusão nem aviso. */
export async function coletarEnergia() {
  const [copel] = await Promise.all(Object.keys(FONTES_ENERGIA).map(coletarEmpresa));
  await carregarEnergia();
  return copel;
}

async function coletarEmpresa(fonte) {
  const { ler, escopo } = FONTES_ENERGIA[fonte];
  const daFonte = o => daCocel(o) === (fonte === "cocel");
  const inicio = Date.now();
  let itens;
  try {
    itens = await ler();
    // Um painel que zera de uma vez é falha da fonte, não normalização do estado inteiro.
    if (!itens.length && energia.lista.filter(daFonte).length >= 20 && Date.now() - tempo(energia.em[fonte]) < 60 * MIN) {
      throw new Error("Lista vazia inesperada");
    }
  } catch (erro) {
    await anotarLeitura(fonte, inicio, erro);
    registrar("aviso", "leitura_falhou", { fonte, erro: erro.message });
    return false;
  }
  const agora = new Date();
  await transacao(async q => {
    const abertas = new Map((await q("select * from ocorrencias where servico = 'energia' and fim is null for update"))
      .filter(daFonte).map(o => [chaveDe(o), o]));
    const encerradas = new Map((await q("select * from ocorrencias where servico = 'energia' and fim > $1::timestamptz - $2::interval order by fim", [agora, REABERTURA]))
      .map(o => [chaveDe(o), o]));
    const vistas = [];
    for (const item of itens) {
      const volta = !abertas.has(chaveDe(item)) && encerradas.get(chaveDe(item));
      if (volta) {
        await q("update ocorrencias set fim = null, fim_impreciso = false where id = $1", [volta.id]);
        await q("insert into ocorrencia_eventos (ocorrencia_id, em, tipo, para) values ($1, $2, 'registrada', $3)", [volta.id, agora, item.previsao]);
      }
      const aberta = volta || abertas.get(chaveDe(item));
      if (!aberta) {
        await abrir(q, "energia", item, agora);
        continue;
      }
      abertas.delete(chaveDe(item));
      vistas.push(aberta.id);
      await atualizar(q, aberta, item, agora);
    }
    await q("update ocorrencias set vista_ultima = $2, ausente_desde = null where id = any($1)", [vistas, agora]);
    const ausentes = [...abertas.values()];
    await encerrar(q, ausentes.filter(o => o.ausente_desde && agora - o.ausente_desde >= prazoDeAusencia()).map(o => o.id), INTERVALO_ENERGIA);
    await q("update ocorrencias set ausente_desde = $2 where id = any($1) and fim is null",
      [ausentes.filter(o => !o.ausente_desde).map(o => o.id), agora]);
    await anotarCobertura(q, fonte, escopo, agora, INTERVALO_ENERGIA);
  });
  await anotarLeitura(fonte, inicio, null);
  return true;
}

/** Diz se uma ocorrência de energia atinge o local: mesmo bairro ou ponto a até 600 m. */
export function distanciaDaOcorrencia(o, pontos) {
  let menor = Infinity;
  for (const [lat, lon] of o.pontos) {
    for (const p of pontos) menor = Math.min(menor, distanciaMetros(p[0], p[1], lat, lon));
  }
  return menor;
}
export function atinge(o, municipio, pontos, bairro) {
  return o.municipio === municipio && ((!!bairro && compacto(o.bairro) === compacto(bairro)) ||
    distanciaDaOcorrencia(o, pontos) <= RAIO_METROS);
}

/** Tudo que ainda não encerrou, inclusive o que saiu da lista há pouco. É a base dos avisos. */
export const energiaAberta = () => energia.lista;
/** O que a Copel lista agora. É o que as telas mostram. */
export const energiaListada = () => energia.lista.filter(o => !o.ausente_desde);
/** Estado da leitura. Com o município, vale a empresa que atende a maior parte dele. */
export function leituraDaEnergia(municipio = null) {
  const empresa = distribuidora(municipio);
  const em = energia.em[empresa?.lida ? "cocel" : "copel"] ?? null;
  return { ok: !!em, atual: !!em && Date.now() - tempo(em) <= VALIDADE_ENERGIA, atualizadoEm: iso(em), empresa, ressalva: ressalvaDaEnergia(municipio) };
}
/** Bairro para cruzar com a lista. Nessas cidades a nossa base só tem os bairros da Copel, e o mais próximo enganaria. */
export const bairroDaEnergia = (municipio, pontos, informado) =>
  informado || (distribuidora(municipio.nome) ? null : bairroAproximado(municipio, pontos));

function montarEnergia(municipio, pontos, informado) {
  const bairro = bairroDaEnergia(municipio, pontos, informado);
  const { ok, atual, atualizadoEm, empresa, ressalva } = leituraDaEnergia(municipio.nome);
  const fonte = empresa?.lida ? empresa.nome : "Copel";
  if (!ok) {
    return { ok, erro: `Não foi possível consultar a ${fonte} agora. Tente novamente em instantes.`, atualizadoEm, empresa, ressalva,
      bairroAproximado: bairro, interrupcoes: [] };
  }
  const interrupcoes = energiaListada().filter(o => o.municipio === municipio.nome).map(o => {
    const metros = distanciaDaOcorrencia(o, pontos);
    const noBairro = !!bairro && compacto(o.bairro) === compacto(bairro);
    return {
      id: o.id, empresa: empresaDa(o), bairro: o.bairro, consumidores: o.consumidores ?? 0, inicio: iso(o.inicio), previsao: iso(o.previsao),
      statusEquipe: o.equipe, programada: o.programada, distancia: Number.isFinite(metros) ? Math.round(metros) : null,
      noBairro, afeta: noBairro || metros <= RAIO_METROS,
    };
  }).sort((a, b) => Number(b.afeta) - Number(a.afeta) || (a.distancia ?? 1e9) - (b.distancia ?? 1e9));
  return { ok, erro: atual ? null : `Não foi possível atualizar os dados da ${fonte} agora. Mostrando a última leitura.`,
    atualizadoEm, empresa, ressalva, bairroAproximado: bairro, interrupcoes };
}

/* ---------------------------------- Água ---------------------------------- */

/** Tempo para ler todas as cidades uma vez. As que têm aviso ativo ou parada aberta são lidas em todo ciclo. */
const VOLTA_AGUA = 30 * MIN;
const POR_CICLO = Math.ceil(MUNICIPIOS.length * Math.min(1, INTERVALO_AGUA / VOLTA_AGUA));
/** Menor que o ciclo: a mesma resposta comparada duas vezes encerraria uma parada na primeira ausência. */
const CACHE_AGUA = Math.min(5 * MIN, INTERVALO_AGUA / 2);
/** Se a Sanepar recusar, o rodízio para por este tempo e só as cidades com aviso ou parada seguem. */
const PAUSA_RECUSA = 60 * MIN;
const FALHAS_SEGUIDAS = 5;

const cacheAgua = new Map();
/** Última leitura boa de cada cidade. */
const aguaLida = new Map();
let recusadaEm = 0;

/** Lê a cidade inteira e guarda no histórico. Pedidos simultâneos dividem a mesma leitura. */
function aguaDaCidade(m) {
  const salvo = cacheAgua.get(m.nome);
  if (salvo && Date.now() - salvo.em < CACHE_AGUA) return salvo.leitura;
  // Onde a água não é da Sanepar, uma parada dela é de cidade vizinha com a área passando do limite.
  const pedido = SEM_SANEPAR.includes(m.nome) ? Promise.resolve([]) : lerSanepar(caixaDe(m.nome));
  const leitura = pedido.then(async paradas => {
    const em = new Date();
    // Falha ao gravar não pode esconder a resposta de quem está consultando.
    const guardada = await guardarAgua(m, paradas, em).then(() => true, erro => {
      registrar("erro", "agua_nao_guardada", { municipio: m.nome, erro: erro.message });
      return false;
    });
    return { paradas, em: em.toISOString(), guardada };
  });
  cacheAgua.set(m.nome, { em: Date.now(), leitura });
  leitura.catch(() => { if (cacheAgua.get(m.nome)?.leitura === leitura) cacheAgua.delete(m.nome); });
  return leitura;
}

/** Bairros de uma área: os que têm o centro dentro de cada polígono ou, se nenhum tem, o mais próximo dele. */
function bairrosDaArea(m, area) {
  return area.flatMap(poligono => {
    const dentro = m.bairros.filter(b => naArea(b.lat, b.lon, [poligono])).map(b => b.bairro);
    return dentro.length ? dentro : [bairroAproximado(m, [centroDe(poligono)]) ?? "Bairro não informado"];
  });
}

/** Diz se a parada atinge o endereço. O nome do bairro só conta para quem consulta o bairro inteiro. */
export const atingeAgua = (o, pontos, bairro = null) => naAreaDe(o, pontos) ||
  (!!bairro && bairrosDaArea(acharMunicipio(o.municipio), o.area ?? []).some(b => compacto(b) === compacto(bairro)));
const naAreaDe = (o, pontos) => pontos.some(([lat, lon]) => naArea(lat, lon, o.area ?? []));

async function guardarAgua(m, paradas, agora) {
  await transacao(async q => {
    const abertas = new Map((await q("select * from ocorrencias where servico = 'agua' and municipio = $1 and fim is null for update", [m.nome]))
      .map(o => [o.codigo, o]));
    const vistas = [];
    for (const p of paradas) {
      const area = recortar(m, p.area);
      if (!area.length) continue;
      const item = { codigo: p.codigo, municipio: m.nome, bairro: bairrosDaArea(m, area)[0], inicio: p.inicio, area,
        previsao: p.normalizacao || p.fim, programada: p.situacao === 1, situacao: p.situacao, motivo: p.motivo };
      const aberta = abertas.get(p.codigo);
      abertas.delete(p.codigo);
      if (aberta) await atualizar(q, aberta, item, agora);
      vistas.push(aberta?.id ?? await abrir(q, "agua", item, agora));
    }
    await q("update ocorrencias set vista_ultima = $2, ausente_desde = null where id = any($1)", [vistas, agora]);
    const ausentes = [...abertas.values()];
    await encerrar(q, ausentes.filter(o => o.ausente_desde).map(o => o.id), VOLTA_AGUA);
    await q("update ocorrencias set ausente_desde = $2 where id = any($1) and fim is null", [ausentes.map(o => o.id), agora]);
    await anotarCobertura(q, "sanepar", m.nome, agora, VOLTA_AGUA);
  });
  aguaLida.set(m.nome, agora);
}

/** Lê primeiro as cidades com aviso ativo ou parada aberta e depois as de leitura mais antiga. Devolve as lidas. */
export async function coletarAgua() {
  const inicio = Date.now();
  const urgentes = new Set((await consulta(`select municipio from inscricoes where confirmado and ativo
    union select municipio from ocorrencias where servico = 'agua' and fim is null`)).map(l => l.municipio));
  const idade = m => tempo(aguaLida.get(m.nome)) ?? 0;
  const rodizio = inicio - recusadaEm < PAUSA_RECUSA ? 0 : POR_CICLO;
  const fila = [...MUNICIPIOS].sort((a, b) => Number(urgentes.has(b.nome)) - Number(urgentes.has(a.nome)) || idade(a) - idade(b) || b.pop - a.pop)
    .slice(0, urgentes.size + rodizio);
  const pedidas = fila.length;
  const lidas = new Set();
  let falha = null;
  let seguidas = 0;
  await Promise.all(Array.from({ length: 3 }, async () => {
    for (let m; (m = fila.shift());) {
      try {
        const { guardada } = await aguaDaCidade(m);
        if (guardada) lidas.add(m.nome);
        seguidas = 0;
      } catch (erro) {
        falha = erro;
        const recusou = /HTTP (403|429)/.test(erro.message);
        if (recusou) recusadaEm = Date.now();
        if (recusou || ++seguidas >= FALHAS_SEGUIDAS) fila.length = 0;
      }
    }
  }));
  if (falha) registrar("aviso", "leitura_falhou", { fonte: "sanepar", cidades: pedidas, lidas: lidas.size, erro: falha.message });
  if (pedidas) await anotarLeitura("sanepar", inicio, lidas.size ? null : falha);
  return lidas;
}

/** Lê a cidade que alguém abriu, sem segurar a página se a Sanepar demorar. */
export const atualizarAgua = m => Promise.race([aguaDaCidade(m).catch(() => {}), esperar(4000, null, { ref: false })]);
export const aguaAtualizadaEm = municipio => iso(aguaLida.get(municipio));
export const CIDADES_DA_SANEPAR = MUNICIPIOS.filter(m => !SEM_SANEPAR.includes(m.nome));
/** Cidades com leitura recente: a volta completa mais uma folga. */
export const cidadesComAgua = () => CIDADES_DA_SANEPAR.filter(m => Date.now() - (tempo(aguaLida.get(m.nome)) ?? 0) < 1.5 * VOLTA_AGUA).length;

/* -------------------------------- Consulta -------------------------------- */

export async function situacao(municipio, pontos, bairroInformado = null) {
  const agua = await aguaDaCidade(municipio).then(
    ({ paradas, em }) => ({ ok: true, erro: null, atualizadoEm: em,
      paradas: paradas.filter(p => atingeAgua({ municipio: municipio.nome, area: p.area }, pontos, bairroInformado)).map(({ area: _area, ...p }) => p) }),
    () => ({ ok: false, erro: "Não foi possível consultar a Sanepar agora. Tente novamente em instantes.", atualizadoEm: null, paradas: [] }),
  );
  const energia = montarEnergia(municipio, pontos, bairroInformado);
  return { municipio: municipio.nome, bairroAproximado: energia.bairroAproximado, energia, agua: { ...agua, ressalva: ressalvaDaAgua(municipio.nome) } };
}

export async function iniciarEstado() {
  await carregarEnergia();
  for (const { escopo, em } of await consulta("select escopo, max(fim) as em from cobertura where fonte = 'sanepar' group by escopo")) aguaLida.set(escopo, em);
}
/** Usado nos testes para simular a passagem do tempo do cache. */
export const esquecerAgua = () => { cacheAgua.clear(); recusadaEm = 0; };
