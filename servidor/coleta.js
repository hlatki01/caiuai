// Compara cada leitura das fontes com o que está aberto no banco e guarda o histórico.
import { acharMunicipio, bairroAproximado } from "./enderecos.js";
import { consulta, transacao, uma } from "./banco.js";
import { lerCopel, lerSanepar } from "./fontes.js";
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

/** Identifica um endereço para a Sanepar pelo ponto consultado: "Minha localização" não é um só lugar. */
export const escopoDoLocal = pontos => pontos.map(p => p.map(n => n.toFixed(4)).join(",")).sort().join(";");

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

async function abrir(q, servico, item, agora) {
  const [linha] = await q(`
    insert into ocorrencias (servico, codigo, municipio, bairro, pontos, consumidores, consumidores_max, inicio, previsao,
      equipe, programada, situacao, motivo, vista_em, vista_ultima)
    values ($1, $2, $3, $4, $5, $6, $6, $7, $8, $9, $10, $11, $12, $13, $13)
    on conflict (servico, codigo, municipio, bairro) where fim is null do update set vista_ultima = $13, ausente_desde = null
    returning id, (xmax = 0) as nova`,
  [servico, item.codigo, item.municipio, item.bairro, JSON.stringify(item.pontos ?? []), item.consumidores ?? null,
    item.inicio ?? agora, item.previsao, item.equipe ?? null, !!item.programada, item.situacao, item.motivo, agora]);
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
  if (!mudancas.length && !diferenca) return false;
  await q(`update ocorrencias set previsao = $2, equipe = $3, situacao = $4, consumidores = $5, pontos = $6,
    consumidores_max = greatest(consumidores_max, $5) where id = $1`,
  [aberta.id, item.previsao, item.equipe ?? null, item.situacao, item.consumidores ?? null, JSON.stringify(item.pontos ?? [])]);
  for (const [tipo, de, para] of mudancas) {
    await q("insert into ocorrencia_eventos (ocorrencia_id, em, tipo, de, para) values ($1, $2, $3, $4, $5)",
      [aberta.id, agora, tipo, de ?? null, para ?? null]);
  }
  return true;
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

let energia = { em: null, lista: [] };

async function carregarEnergia() {
  const lista = await consulta("select * from ocorrencias where servico = 'energia' and fim is null");
  const fonte = await uma("select ultima_ok from fontes where fonte = 'copel'");
  energia = { em: fonte?.ultima_ok ?? null, lista };
}

export async function coletarEnergia() {
  const inicio = Date.now();
  let itens;
  try {
    itens = await lerCopel();
    // Um painel que zera de uma vez é falha da fonte, não normalização do estado inteiro.
    if (!itens.length && energia.lista.length >= 20 && Date.now() - tempo(energia.em) < 60 * MIN) {
      throw new Error("Lista vazia inesperada da Copel");
    }
  } catch (erro) {
    await anotarLeitura("copel", inicio, erro);
    registrar("aviso", "leitura_falhou", { fonte: "copel", erro: erro.message });
    return false;
  }
  const agora = new Date();
  await transacao(async q => {
    const abertas = new Map((await q("select * from ocorrencias where servico = 'energia' and fim is null for update"))
      .map(o => [chaveDe(o), o]));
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
    await anotarCobertura(q, "copel", "PR", agora, INTERVALO_ENERGIA);
  });
  await anotarLeitura("copel", inicio, null);
  await carregarEnergia();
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
export const energiaAtualizadaEm = () => energia.em;
export const energiaAtual = () => !!energia.em && Date.now() - tempo(energia.em) <= VALIDADE_ENERGIA;

function montarEnergia(municipio, pontos, bairro) {
  const atualizadoEm = iso(energia.em);
  if (!energia.em) {
    return { ok: false, erro: "Não foi possível consultar a Copel agora. Tente novamente em instantes.", atualizadoEm,
      bairroAproximado: bairro, interrupcoes: [] };
  }
  const interrupcoes = energiaListada().filter(o => o.municipio === municipio.nome).map(o => {
    const metros = distanciaDaOcorrencia(o, pontos);
    const noBairro = !!bairro && compacto(o.bairro) === compacto(bairro);
    return {
      id: o.id, bairro: o.bairro, consumidores: o.consumidores ?? 0, inicio: iso(o.inicio), previsao: iso(o.previsao),
      statusEquipe: o.equipe, programada: o.programada, distancia: Number.isFinite(metros) ? Math.round(metros) : null,
      noBairro, afeta: noBairro || metros <= RAIO_METROS,
    };
  }).sort((a, b) => Number(b.afeta) - Number(a.afeta) || (a.distancia ?? 1e9) - (b.distancia ?? 1e9));
  return { ok: true, erro: energiaAtual() ? null : "Não foi possível atualizar os dados da Copel agora. Mostrando a última leitura.",
    atualizadoEm, bairroAproximado: bairro, interrupcoes };
}

/* ---------------------------------- Água ---------------------------------- */

const cacheAgua = new Map();
/** Consulta a Sanepar uma vez por endereço a cada dois minutos, mesmo com pedidos simultâneos. */
function aguaDoLocal(pontos) {
  const chave = escopoDoLocal(pontos);
  const salvo = cacheAgua.get(chave);
  if (salvo && Date.now() - salvo.em < Math.min(2 * MIN, INTERVALO_AGUA)) return salvo.leitura;
  const leitura = lerSanepar(pontos).then(paradas => ({ paradas, em: new Date().toISOString() }));
  cacheAgua.set(chave, { em: Date.now(), leitura });
  leitura.catch(() => cacheAgua.delete(chave));
  if (cacheAgua.size > 2000) cacheAgua.delete(cacheAgua.keys().next().value);
  return leitura;
}

async function compararAgua(local, paradas, agora) {
  await transacao(async q => {
    const ligadas = new Map((await q(`
      select o.*, l.ausente_desde as local_ausente from ocorrencia_locais l join ocorrencias o on o.id = l.ocorrencia_id
      where l.escopo = $1 and l.fim is null for update`, [local.escopo])).map(o => [o.codigo, o]));
    for (const p of paradas) {
      const item = { codigo: p.codigo, municipio: local.municipio, bairro: local.bairro, inicio: p.inicio,
        previsao: p.normalizacao || p.fim, programada: p.situacao === 1, situacao: p.situacao, motivo: p.motivo };
      const aberta = ligadas.get(p.codigo);
      ligadas.delete(p.codigo);
      const id = aberta?.id ?? await abrir(q, "agua", item, agora);
      const atual = aberta ?? (await q("select * from ocorrencias where id = $1", [id]))[0];
      await atualizar(q, atual, item, agora);
      await q("update ocorrencias set vista_ultima = $2, ausente_desde = null where id = $1", [id, agora]);
      await q(`insert into ocorrencia_locais (ocorrencia_id, escopo) values ($1, $2)
        on conflict (ocorrencia_id, escopo) do update set ausente_desde = null, fim = null`, [id, local.escopo]);
    }
    for (const o of ligadas.values()) {
      if (!o.local_ausente) {
        await q("update ocorrencia_locais set ausente_desde = $3 where ocorrencia_id = $1 and escopo = $2", [o.id, local.escopo, agora]);
        await q("update ocorrencias set ausente_desde = $2 where id = $1 and ausente_desde is null", [o.id, agora]);
        continue;
      }
      await q("update ocorrencia_locais set fim = ausente_desde where ocorrencia_id = $1 and escopo = $2", [o.id, local.escopo]);
      const [outro] = await q("select 1 from ocorrencia_locais where ocorrencia_id = $1 and fim is null limit 1", [o.id]);
      if (!outro) await encerrar(q, [o.id], INTERVALO_AGUA);
    }
    await anotarCobertura(q, "sanepar", local.escopo, agora, INTERVALO_AGUA);
  });
}

/** Endereços com aviso ativo: são eles que a coleta de água acompanha. */
export async function locaisAcompanhados() {
  const linhas = await consulta("select distinct municipio, bairro, pontos from inscricoes where confirmado and ativo");
  const locais = new Map();
  for (const l of linhas) {
    const escopo = escopoDoLocal(l.pontos);
    if (!locais.has(escopo)) {
      locais.set(escopo, { escopo, municipio: l.municipio, pontos: l.pontos,
        bairro: l.bairro || bairroAproximado(acharMunicipio(l.municipio), l.pontos) || "Bairro não informado" });
    }
  }
  return [...locais.values()];
}

/** Devolve os escopos lidos com sucesso nesta rodada. */
export async function coletarAgua() {
  const inicio = Date.now();
  const locais = await locaisAcompanhados();
  const lidos = new Set();
  let falha = null;
  const fila = [...locais];
  await Promise.all(Array.from({ length: 3 }, async () => {
    for (let local; (local = fila.shift());) {
      try {
        const { paradas } = await aguaDoLocal(local.pontos);
        await compararAgua(local, paradas, new Date());
        lidos.add(local.escopo);
      } catch (erro) {
        falha = erro;
      }
    }
  }));
  if (falha) registrar("aviso", "leitura_falhou", { fonte: "sanepar", locais: locais.length, lidos: lidos.size, erro: falha.message });
  if (locais.length) await anotarLeitura("sanepar", inicio, lidos.size ? null : falha);
  // Endereço que deixou de ser acompanhado não pode manter uma parada aberta para sempre.
  await transacao(async q => {
    await q("delete from ocorrencia_locais where fim is null and escopo <> all($1)", [locais.map(l => l.escopo)]);
    const soltas = await q(`select id from ocorrencias o where servico = 'agua' and fim is null
      and not exists (select 1 from ocorrencia_locais l where l.ocorrencia_id = o.id and l.fim is null)`);
    await encerrar(q, soltas.map(o => o.id), INTERVALO_AGUA, true);
  });
  return lidos;
}

/* -------------------------------- Consulta -------------------------------- */

export async function situacao(municipio, pontos, bairroInformado = null) {
  const bairro = bairroInformado || bairroAproximado(municipio, pontos);
  const agua = await aguaDoLocal(pontos).then(
    ({ paradas, em }) => ({ ok: true, erro: null, atualizadoEm: em, paradas }),
    () => ({ ok: false, erro: "Não foi possível consultar a Sanepar agora. Tente novamente em instantes.", atualizadoEm: null, paradas: [] }),
  );
  return { municipio: municipio.nome, bairroAproximado: bairro, energia: montarEnergia(municipio, pontos, bairro), agua };
}

export const iniciarEstado = carregarEnergia;
/** Usado nos testes para simular a passagem do tempo do cache. */
export const esquecerAgua = () => cacheAgua.clear();
