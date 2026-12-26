// Relatos dos moradores. A posição de quem relata nunca é guardada, só a rua ou o bairro informado.
import crypto from "node:crypto";
import { avisarRadar } from "./avisos.js";
import { consulta, transacao, uma } from "./banco.js";
import { acharMunicipio, bairroAproximado, geocodificarEsri, MUNICIPIOS, TIPO_LOGRADOURO } from "./enderecos.js";
import { partesLocais } from "./estatisticas.js";
import { buscarJson, compacto, registrar, slug } from "./util.js";

const SINTOMAS = { energia: ["meia_fase", "falhando", "caindo"], agua: ["so_ar", "agua_fraca", "sem_agua"] };
const NOMES_SINTOMAS = { meia_fase: "Meia fase", falhando: "Falhando", caindo: "Caindo", so_ar: "Só ar", agua_fraca: "Água fraca", sem_agua: "Sem água" };
export const PROBLEMAS = { sem_conexao: "Sem conexão", lenta: "Internet lenta", oscilando: "Oscilando" };
const SERVICOS = ["energia", "agua", "internet"];
/** Sem confirmação nesse prazo, um relato aberto deixa de contar como falta atual. */
export const VALIDADE_RELATO = "24 hours";
const RELATOS_POR_HORA = 10;
/** Celulares da mesma operadora dividem o IP, então cada origem conta até três pessoas no radar. */
const PESSOAS_POR_ORIGEM = 3;

export const chaveComunidade = (tipoLocal, municipio, nome) => `${tipoLocal === "bairro" ? "b" : "r"}|${compacto(municipio)}|${compacto(nome)}`;

export function normalizarDispositivo(valor) {
  return String(valor || "").replace(/[^a-zA-Z0-9-]/g, "").slice(0, 64) || "anon";
}

export function normalizarLocal(fonte) {
  const municipio = acharMunicipio(fonte?.municipio || "");
  const nome = String(fonte?.nome || "").trim().slice(0, 120);
  if (!municipio || !nome) return null;
  const tipoLocal = fonte.tipoLocal === "bairro" ? "bairro" : "rua";
  return { tipoLocal, municipio: municipio.nome, nome, chave: chaveComunidade(tipoLocal, municipio.nome, nome) };
}

/* ------------------------------- Antispam --------------------------------- */

let segredo;
/** Hash do IP que muda todo dia: serve para limitar abuso, não para identificar alguém. */
async function origemDe(ip) {
  if (!segredo) {
    await consulta("insert into configuracoes (chave, valor) values ('segredo_origem', $1) on conflict do nothing", [JSON.stringify(crypto.randomBytes(32).toString("hex"))]);
    segredo = (await uma("select valor from configuracoes where chave = 'segredo_origem'")).valor;
  }
  return crypto.createHmac("sha256", segredo).update(`${partesLocais(new Date()).dia}|${ip}`).digest("hex").slice(0, 32);
}

async function recusar(dispositivo, origem) {
  if (dispositivo === "anon") return { status: 400, erro: "Ative o armazenamento do navegador para participar." };
  if (await uma("select 1 from dispositivos_bloqueados where dispositivo = $1", [dispositivo])) {
    return { status: 403, erro: "Este navegador não pode mais enviar relatos." };
  }
  const recentes = await uma(`select count(*) filter (where dispositivo = $1) as meus, count(*) as todos from relato_confirmacoes
    where (dispositivo = $1 or origem = $2) and em > now() - interval '1 hour'`, [dispositivo, origem]);
  if (recentes.meus >= RELATOS_POR_HORA || recentes.todos >= RELATOS_POR_HORA * 3) {
    return { status: 429, erro: "Muitos relatos em pouco tempo. Tente novamente mais tarde." };
  }
  return null;
}

/* ------------------------------- Referências ------------------------------ */

// Guarda a referência pública da rua, nunca a posição GPS do morador.
const referencias = new Map();
export async function lembrarRua(m, nome, pontos, geocodificada) {
  if (!nome || !pontos.length || nome === "Minha localização") return;
  const bairro = bairroAproximado(m, pontos);
  const b = m.bairros.find(item => item.bairro === bairro);
  if (!b) return;
  const chave = chaveComunidade("rua", m.nome, nome);
  if (!geocodificada && referencias.has(chave)) return;
  const [lat, lon] = geocodificada ? pontos[0] : [b.lat, b.lon];
  referencias.set(chave, { nome, bairro, lat, lon, geocodificada: !!geocodificada });
  if (referencias.size > 3000) referencias.delete(referencias.keys().next().value);
}

async function gravarReferencia(q, chave) {
  const r = referencias.get(chave);
  if (!r) return;
  await q(`insert into comunidade_locais (chave, nome, bairro, bairro_postal, lat, lon, geocodificada) values ($1, $2, $3, $4, $5, $6, $7)
    on conflict (chave) do update set nome = $2, bairro = $3, lat = $5, lon = $6, geocodificada = true,
      bairro_postal = coalesce($4, comunidade_locais.bairro_postal) where $7`,
  [chave, r.nome, r.bairro, r.bairroPostal ?? null, r.lat, r.lon, r.geocodificada]);
}

// A referência postal e o ponto de bairro mais próximo podem ser diferentes.
async function completarRua(local) {
  if (local.tipoLocal !== "rua" || local.nome === "Minha localização") return;
  const { chave, municipio, nome } = local;
  const m = acharMunicipio(municipio);
  const salva = await uma("select * from comunidade_locais where chave = $1", [chave]);
  if (!referencias.has(chave) && !salva) {
    try {
      const geo = await geocodificarEsri(nome, null, m);
      if (!geo || compacto(geo.rua) !== compacto(nome)) return;
      await lembrarRua(m, nome, geo.pontos, true);
    } catch { return; }
  }
  const ref = referencias.get(chave);
  if (salva?.bairro_postal || ref?.bairroPostal || (!ref && !salva)) return;
  try {
    const rua = nome.replace(TIPO_LOGRADOURO, "").trim();
    if (rua.length < 3) return;
    const lista = await buscarJson(`https://viacep.com.br/ws/PR/${encodeURIComponent(municipio)}/${encodeURIComponent(rua)}/json/`, { timeout: 3500 });
    const bairros = new Set(lista.filter(r => r.uf === "PR" && compacto(r.localidade) === m.compacto &&
      compacto(r.logradouro) === compacto(nome) && r.bairro).map(r => compacto(r.bairro)));
    const bairro = m.bairros.find(b => bairros.has(compacto(b.bairro)));
    if (bairros.size !== 1 || !bairro) return;
    if (ref) ref.bairroPostal = bairro.bairro;
    await consulta("update comunidade_locais set bairro_postal = $2 where chave = $1", [chave, bairro.bairro]);
  } catch {
    // A indisponibilidade da consulta postal não impede o registro local.
  }
}

export async function atualizarReferenciasAntigas() {
  for (const { chave, nome } of await consulta("select chave, nome from comunidade_locais where bairro_postal is null and chave like 'r|%'")) {
    const m = MUNICIPIOS.find(x => x.compacto === chave.split("|")[1]);
    if (m) await completarRua({ tipoLocal: "rua", municipio: m.nome, nome, chave });
  }
}

/* --------------------------------- Leitura -------------------------------- */

const RELATO = `select r.*, coalesce(l.nome, null) as rua, o.nome as nome_operadora,
  (select count(*) from relato_votos v where v.relato_id = r.id and voto = 'cima') as cima,
  (select count(*) from relato_votos v where v.relato_id = r.id and voto = 'baixo') as baixo,
  (select voto from relato_votos v where v.relato_id = r.id and dispositivo = $1) as meu_voto,
  exists (select 1 from relato_voltou v where v.relato_id = r.id and dispositivo = $1) as eu_voltei,
  greatest(1, (select count(*) from relato_confirmacoes c where c.relato_id = r.id)) as pessoas,
  exists (select 1 from relato_confirmacoes c where c.relato_id = r.id and dispositivo = $1) as eu_confirmei,
  coalesce((select max(em) from relato_confirmacoes c where c.relato_id = r.id), r.inicio) as confirmado_em
  from relatos r left join comunidade_locais l on l.chave = r.local left join operadoras o on o.id = r.operadora`;

const relatoPublico = r => ({
  id: r.id, servico: r.servico, inicio: r.inicio.toISOString(), fim: r.fim?.toISOString() ?? null,
  duracaoMs: r.fim ? Math.max(0, r.fim - r.inicio) : null,
  votosCima: r.cima, votosBaixo: r.baixo, meuVoto: r.meu_voto, euVoltei: r.eu_voltei,
  pessoas: r.pessoas, euConfirmei: r.eu_confirmei, confirmadoEm: r.confirmado_em.toISOString(),
  recente: !r.fim && Date.now() - r.confirmado_em < 86400000,
  operadora: r.operadora ? { id: r.operadora, nome: r.nome_operadora } : null,
  problema: r.problema ? PROBLEMAS[r.problema] : null,
});

/** Conta os relatos do local por dia (14 dias), mês (12 meses) e ano (5 anos). */
function graficoDoLocal(relatos) {
  const agora = new Date();
  const serie = lista => new Map(lista.map(([chave, rotulo]) => [chave, { rotulo, agua: 0, energia: 0, internet: 0 }]));
  const [ano, mes] = partesLocais(agora).dia.split("-").map(Number);
  const dias = serie(Array.from({ length: 14 }, (_, i) => partesLocais(new Date(agora - (13 - i) * 86400000)).dia)
    .map(d => [d, `${d.slice(8, 10)}/${d.slice(5, 7)}`]));
  const meses = serie(Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(ano, mes - 12 + i, 1)).toISOString().slice(0, 7))
    .map(m => [m, `${m.slice(5)}/${m.slice(2, 4)}`]));
  const anos = serie(Array.from({ length: 5 }, (_, i) => String(ano - 4 + i)).map(a => [a, a]));
  for (const r of relatos) {
    const { dia, mes: m } = partesLocais(r.inicio);
    for (const p of [dias.get(dia), meses.get(m), anos.get(dia.slice(0, 4))]) if (p) p[r.servico]++;
  }
  return { dia: [...dias.values()], mes: [...meses.values()], ano: [...anos.values()] };
}

async function sintomasDe(chaves, servico, dispositivo) {
  const linhas = await consulta(`select s.sintoma, s.local, l.nome, count(*) as total, bool_or(dispositivo = $3) as votou, max(em) as em
    from sintoma_votos s left join comunidade_locais l on l.chave = s.local where local = any($1) and servico = $2 group by 1, 2, 3 order by 3`,
  [chaves, servico, dispositivo]);
  return SINTOMAS[servico].map(chave => {
    const daChave = linhas.filter(l => l.sintoma === chave);
    const vizinhas = daChave.filter(l => l.local !== chaves[0]);
    return { chave, rotulo: NOMES_SINTOMAS[chave], total: daChave.reduce((t, l) => t + l.total, 0),
      votou: daChave.some(l => l.local === chaves[0] && l.votou),
      ...(vizinhas.length && { origens: vizinhas.map(l => `${l.nome} (${l.total})`) }) };
  });
}

export async function comunidadeDoLocal(local, dispositivo) {
  const chaves = [local.chave];
  if (local.tipoLocal === "bairro") {
    const ruas = await consulta("select chave, bairro, bairro_postal from comunidade_locais where chave like $1", [`r|${compacto(local.municipio)}|%`]);
    chaves.push(...ruas.filter(r => [r.bairro, r.bairro_postal].some(b => b && compacto(b) === compacto(local.nome))).map(r => r.chave));
  }
  const relatos = await consulta(`${RELATO} where r.local = any($2) and not r.oculto and r.inicio > now() - interval '5 years' order by r.inicio desc`, [dispositivo, chaves]);
  const publico = r => ({ ...relatoPublico(r), origem: r.rua || local.nome, direto: r.local === local.chave });
  const [energia, agua] = await Promise.all(["energia", "agua"].map(s => sintomasDe(chaves, s, dispositivo)));
  return {
    abertos: relatos.filter(r => !r.fim).map(publico),
    historico: relatos.filter(r => r.fim).slice(0, 20).map(publico),
    sintomas: { energia, agua },
    grafico: graficoDoLocal(relatos),
  };
}

/** Relatos e votos de uma cidade, por rua ou bairro. */
export async function mapaMunicipio(m) {
  const prefixo = `%|${m.compacto}|%`;
  const [ruas, relatos, sintomas] = await Promise.all([
    consulta("select * from comunidade_locais where chave like $1", [`r|${m.compacto}|%`]),
    consulta(`select r.local, r.servico, r.fim, coalesce((select max(em) from relato_confirmacoes c where c.relato_id = r.id), r.inicio) > now() - interval '${VALIDADE_RELATO}' as recente
      from relatos r where r.local like $1 and not oculto and r.inicio > now() - interval '1 year'`, [prefixo]),
    consulta("select local, servico, sintoma, count(*) as total, max(em) as em from sintoma_votos where local like $1 group by 1, 2, 3", [prefixo]),
  ]);
  const locais = new Map(ruas.map(r => [r.chave, { nome: r.nome, bairro: r.bairro, bairroPostal: r.bairro_postal ?? undefined, ponto: [r.lat, r.lon] }]));
  for (const b of m.bairros) locais.set(chaveComunidade("bairro", m.nome, b.bairro), { nome: b.bairro, bairro: b.bairro, ponto: [b.lat, b.lon] });
  const pontos = [];
  for (const [chave, ref] of locais) {
    const servicos = [];
    for (const servico of SERVICOS) {
      const falhas = relatos.filter(r => r.local === chave && r.servico === servico);
      const abertas = falhas.filter(r => !r.fim && r.recente).length;
      const ultimoFim = Math.max(0, ...falhas.filter(r => r.fim).map(r => r.fim.getTime()));
      const votos = sintomas.filter(s => s.local === chave && s.servico === servico).map(s => ({
        rotulo: NOMES_SINTOMAS[s.sintoma], total: s.total, quando: s.em?.getTime(),
        recente: !!s.em && Date.now() - s.em < 86400000 && s.em > ultimoFim,
      }));
      if (falhas.length || votos.length) servicos.push({ servico, aberta: abertas > 0, abertas, sintomas: votos, encerradas: falhas.length - abertas });
    }
    if (servicos.length) pontos.push({ ...ref, tipo: chave.startsWith("b|") ? "bairro" : "rua", servicos });
  }
  return { centro: [m.lat, m.lon], pontos };
}

/* -------------------------------- Participar ------------------------------ */

const buscarRelato = async (id, dispositivo) => relatoPublico(await uma(`${RELATO} where r.id = $2`, [dispositivo, id]));

async function operadoraDe(dados) {
  if (dados.operadora) return uma("select id, nome from operadoras where id = $1 and aprovada", [String(dados.operadora)]);
  return null;
}

/** Provedor que ainda não está na lista: fica aguardando aprovação no painel. */
export async function sugerirOperadora(nome) {
  const limpo = String(nome || "").trim().replace(/\s+/g, " ").slice(0, 60);
  if (!/^[\p{L}\d][\p{L}\d .&+-]+$/u.test(limpo)) return { status: 400, erro: "Informe o nome do provedor." };
  if ((await uma("select count(*) as n from operadoras where not aprovada")).n >= 200) return { status: 429, erro: "Muitas sugestões em análise. Tente mais tarde." };
  await consulta("insert into operadoras (id, nome) values ($1, $2) on conflict do nothing", [slug(limpo), limpo]);
  return { status: 202, corpo: { ok: true } };
}
export const operadoras = () => consulta("select id, nome from operadoras where aprovada order by nome");

export async function registrarRelato(dados, ip) {
  const local = normalizarLocal(dados);
  if (!local) return { status: 400, erro: "Informe um município do Paraná e a rua ou o bairro." };
  const servico = SERVICOS.includes(dados.servico) ? dados.servico : null;
  if (!servico) return { status: 400, erro: "Informe o serviço (energia, água ou internet)." };
  if (!["sem", "voltou"].includes(dados.acao)) return { status: 400, erro: "Ação inválida." };
  const operadora = servico === "internet" ? await operadoraDe(dados) : null;
  if (servico === "internet" && !operadora) return { status: 400, erro: "Escolha a sua operadora." };
  const problema = servico === "internet" ? (Object.hasOwn(PROBLEMAS, dados.problema) ? dados.problema : "sem_conexao") : null;
  const dispositivo = normalizarDispositivo(dados.dispositivo);
  const origem = await origemDe(ip);
  const recusa = await recusar(dispositivo, origem);
  if (recusa) return recusa;

  await completarRua(local);
  const r = await transacao(async q => {
    await q("select pg_advisory_xact_lock(hashtext($1))", [`${local.chave}|${servico}|${operadora?.id ?? ""}`]);
    await gravarReferencia(q, local.chave);
    const filtro = "local = $1 and servico = $2 and operadora is not distinct from $3 and not oculto";
    const base = [local.chave, servico, operadora?.id ?? null];
    const [aberto] = await q(`select * from relatos where ${filtro} and fim is null`, base);
    const [ref] = await q("select bairro from comunidade_locais where chave = $1", [local.chave]);
    const criar = async (inicio, fim) => {
      const id = crypto.randomUUID();
      await q(`insert into relatos (id, local, servico, inicio, fim, municipio, bairro, operadora, problema) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [id, local.chave, servico, inicio, fim, local.municipio, local.tipoLocal === "bairro" ? local.nome.toUpperCase() : ref?.bairro ?? null, operadora?.id ?? null, problema]);
      return id;
    };
    const confirmar = id => q(`insert into relato_confirmacoes (relato_id, dispositivo, origem) values ($1, $2, $3)
      on conflict (relato_id, dispositivo) do update set em = now(), origem = $3`, [id, dispositivo, origem]);
    const voltou = id => q("insert into relato_voltou (relato_id, dispositivo) values ($1, $2) on conflict do nothing returning 1", [id, dispositivo]);

    if (dados.acao === "sem") {
      if (aberto) {
        await confirmar(aberto.id);
        return { status: 200, id: aberto.id, jaRegistrado: true };
      }
      const id = await criar(new Date(), null);
      await confirmar(id);
      // Uma nova falha recomeça a votação de sintomas deste serviço.
      await q("delete from sintoma_votos where local = $1 and servico = $2", [local.chave, servico]);
      return { status: 201, id };
    }
    if (aberto) {
      await voltou(aberto.id);
      await q("update relatos set fim = now() where id = $1", [aberto.id]);
      return { status: 200, id: aberto.id };
    }
    // Permite avisar que voltou mesmo sem relato anterior (ex.: falha divulgada só pela Copel/Sanepar).
    const t = new Date(dados.inicio || NaN).getTime();
    const inicio = new Date(t <= Date.now() && t >= Date.now() - 7 * 86400000 ? t : Date.now());
    // Cada falha gera um único registro no histórico.
    const [recente] = await q(`select r.id from relatos r where ${filtro} and fim is not null
      and (inicio = $4 or fim > now() - interval '2 hours' or $4 between inicio and fim) order by fim desc limit 1`, [...base, inicio]);
    if (recente) {
      await voltou(recente.id);
      return { status: 200, id: recente.id, jaRegistrado: true };
    }
    const id = await criar(inicio, new Date());
    await voltou(id);
    return { status: 201, id };
  });
  if (dados.acao === "sem") await atualizarRadar().catch(erro => registrar("erro", "radar_falhou", { erro: erro.message }));
  return { status: r.status, corpo: { ok: true, jaRegistrado: r.jaRegistrado, relato: await buscarRelato(r.id, dispositivo) } };
}

export async function votarRelato(dados) {
  const voto = ["cima", "baixo"].includes(dados.voto) ? dados.voto : null;
  if (!voto) return { status: 400, erro: "Voto inválido." };
  const dispositivo = normalizarDispositivo(dados.dispositivo);
  const id = String(dados.relatoId || "");
  if (!await uma("select 1 from relatos where id = $1 and not oculto", [id])) return { status: 404, erro: "Relato não encontrado." };
  const [igual] = await consulta("delete from relato_votos where relato_id = $1 and dispositivo = $2 and voto = $3 returning 1", [id, dispositivo, voto]);
  if (!igual) {
    await consulta("insert into relato_votos (relato_id, dispositivo, voto) values ($1, $2, $3) on conflict (relato_id, dispositivo) do update set voto = $3", [id, dispositivo, voto]);
  }
  const r = await buscarRelato(id, dispositivo);
  return { status: 200, corpo: { ok: true, votosCima: r.votosCima, votosBaixo: r.votosBaixo, meuVoto: r.meuVoto } };
}

export async function votarSintoma(dados) {
  const local = normalizarLocal(dados);
  if (!local) return { status: 400, erro: "Informe um município do Paraná e a rua ou o bairro." };
  if (!SINTOMAS[dados.servico]) return { status: 400, erro: "Informe o serviço (energia ou água)." };
  if (!SINTOMAS[dados.servico].includes(dados.sintoma)) return { status: 400, erro: "Sintoma inválido." };
  const dispositivo = normalizarDispositivo(dados.dispositivo);
  await completarRua(local);
  await transacao(async q => {
    await gravarReferencia(q, local.chave);
    const base = [local.chave, dados.servico, dados.sintoma, dispositivo];
    const [tinha] = await q("delete from sintoma_votos where local = $1 and servico = $2 and sintoma = $3 and dispositivo = $4 returning 1", base);
    if (!tinha) await q("insert into sintoma_votos (local, servico, sintoma, dispositivo, em) values ($1, $2, $3, $4, now()) on conflict do nothing", base);
  });
  return { status: 200, corpo: { ok: true, sintomas: await sintomasDe([local.chave], dados.servico, dispositivo) } };
}

/* ---------------------------------- Radar --------------------------------- */

export async function limiarRadar() {
  return (await uma("select valor from configuracoes where chave = 'radar_minimo'"))?.valor ?? 3;
}

/**
 * Abre um alerta quando, em um bairro, o número de pessoas na última hora passa do mínimo
 * e de três vezes a média por hora dos últimos 30 dias. Fecha quando os relatos param por duas horas.
 */
export async function atualizarRadar() {
  const novos = await consulta(`
    with pessoas as (
      select r.municipio, r.bairro, r.servico, r.operadora, c.origem, least(count(distinct c.dispositivo), ${PESSOAS_POR_ORIGEM}) as n
      from relato_confirmacoes c join relatos r on r.id = c.relato_id
      where c.em > now() - interval '1 hour' and r.bairro is not null and not r.oculto and r.fim is null group by 1, 2, 3, 4, 5),
    concentracao as (select municipio, bairro, servico, operadora, sum(n)::int as pessoas from pessoas group by 1, 2, 3, 4),
    comum as (
      select r.municipio, r.bairro, r.servico, r.operadora, count(*) / 720.0 as por_hora
      from relato_confirmacoes c join relatos r on r.id = c.relato_id
      where c.em between now() - interval '30 days' and now() - interval '1 hour' and not r.oculto group by 1, 2, 3, 4)
    insert into radar (municipio, bairro, servico, operadora, pessoas)
    select c.municipio, c.bairro, c.servico, c.operadora, c.pessoas from concentracao c
      left join comum m on m.municipio = c.municipio and m.bairro = c.bairro and m.servico = c.servico and m.operadora is not distinct from c.operadora
    where c.pessoas >= $1 and c.pessoas > 3 * coalesce(m.por_hora, 0)
    on conflict (municipio, bairro, servico, coalesce(operadora, '')) where fim is null do update set pessoas = greatest(radar.pessoas, excluded.pessoas)
    returning *, (xmax = 0) as novo, (select nome from operadoras o where o.id = radar.operadora) as "nomeOperadora"`, [await limiarRadar()]);
  await consulta(`update radar d set fim = now() where fim is null and not exists (
    select 1 from relatos r join relato_confirmacoes c on c.relato_id = r.id where r.municipio = d.municipio and r.bairro = d.bairro and r.servico = d.servico
      and r.operadora is not distinct from d.operadora and r.fim is null and not r.oculto and c.em > now() - interval '2 hours')`);
  for (const alerta of novos.filter(a => a.novo)) await avisarRadar(alerta);
}

/** Alertas abertos, com a classificação: em investigação, ou confirmado quando a fonte oficial também registra. */
export async function radarAberto(municipio = null) {
  return consulta(`select d.id, d.municipio, d.bairro, d.servico, o.nome as operadora, d.pessoas, d.inicio,
      exists (select 1 from ocorrencias x where x.fim is null and x.servico = d.servico and x.municipio = d.municipio and upper(x.bairro) = upper(d.bairro)) as confirmado
    from radar d left join operadoras o on o.id = d.operadora where d.fim is null and ($1::text is null or d.municipio = $1) order by d.pessoas desc`, [municipio]);
}
