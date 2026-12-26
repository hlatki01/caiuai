// Decide o que avisar, guarda na fila e entrega. A fila vive no banco: sobrevive a reinícios.
import { consulta, transacao, uma } from "./banco.js";
import { atinge, energiaAberta, escopoDoLocal } from "./coleta.js";
import { bairroAproximado, acharMunicipio } from "./enderecos.js";
import { enviarEmail, enviarPush, enviarWhatsapp, modeloEmail, publicUrl } from "./envio.js";
import { ocorrenciasDoLocal, partesLocais } from "./estatisticas.js";
import { SITUACAO_AGUA } from "./fontes.js";
import { rotulo } from "./inscricoes.js";
import { escapar, formatarQuando, registrar } from "./util.js";

const HORA = 3600000;
/** Espera antes de cada nova tentativa, em segundos. Depois da última, o aviso é dado como falho. */
const ESPERAS = [60, 300, 900, 3600, 10800];
/** O Google chega a responder 410 nos primeiros segundos de uma assinatura válida. Nova assim, a recusa não prova que ela acabou. */
const ASSINATURA_NOVA = 10 * 60000;
const SERVICOS = { energia: "Energia elétrica (Copel)", agua: "Água (Sanepar)" };

/* ---------------------------------- Textos --------------------------------- */

export const TITULOS = {
  falta_energia: "Falha de energia elétrica",
  falta_agua: "Falha no abastecimento de água",
  falta_internet: "Possível falha de internet",
  normalizado: "Situação normalizada",
  previsao: "Mudança na previsão de retorno",
  programada: "Manutenção programada",
  agravamento: "Interrupção ficou maior",
  comunidade: "Vizinhos relatam falta",
  resumo: "Resumo do seu local",
  teste: "Notificação de teste",
};
/** Título definido no painel administrativo, ou o padrão. */
export async function tituloDe(tipo, padrao = TITULOS[tipo]) {
  const modelos = await uma("select valor from configuracoes where chave = 'titulos'");
  return modelos?.valor[tipo] || padrao;
}

function descrever(o) {
  const inicio = formatarQuando(o.inicio);
  const futuro = new Date(o.inicio) > new Date();
  const previsao = o.previsao ? ` Previsão de retorno: ${formatarQuando(o.previsao)}.` : " Sem previsão de retorno informada.";
  if (o.servico === "energia") {
    const tipo = o.programada ? "desligamento programado" : "falha de energia";
    return `${SERVICOS.energia}: ${tipo} no bairro ${o.bairro}, ${o.consumidores ?? 0} consumidor(es), ${futuro ? "a partir de" : "desde"} ${inicio}.${previsao}`;
  }
  const motivo = o.motivo ? ` Motivo: ${o.motivo.charAt(0) + o.motivo.slice(1).toLowerCase()}.` : "";
  return `${SERVICOS.agua}: ${(SITUACAO_AGUA[o.situacao] || "interrupção registrada").toLowerCase()}.${motivo} Início: ${inicio}.${previsao}`;
}

/* --------------------------------- Mudanças -------------------------------- */

const noFuturo = o => (o.programada || o.situacao === 1) && new Date(o.inicio) > new Date();
const retrato = o => ({ p: o.previsao ? new Date(o.previsao).getTime() : null, s: o.situacao ?? null, c: o.consumidores ?? 0 });

/** Compara o que já foi visto com o que está aberto agora. `antes` nulo é a primeira leitura. */
export function compararEstado(servico, antes, atuais) {
  if (!antes) return [];
  const falta = `falta_${servico}`;
  const mudancas = [];
  const novas = atuais.filter(o => !antes[o.id]);
  const comecaram = atuais.filter(o => antes[o.id]?.s === 1 && o.situacao === 2);
  const agendadas = novas.filter(noFuturo);
  const emCurso = [...novas.filter(o => !noFuturo(o)), ...comecaram];
  if (agendadas.length) mudancas.push({ tipo: "programada", ocorrencias: agendadas });
  if (emCurso.length) {
    const titulo = servico === "energia" && emCurso.every(o => o.programada) ? "Desligamento de energia programado"
      : servico === "agua" && emCurso.every(o => o.situacao === 3) ? "Abastecimento de água em normalização" : undefined;
    mudancas.push({ tipo: falta, ocorrencias: emCurso, titulo });
  }
  const normalizando = atuais.filter(o => antes[o.id] && antes[o.id].s !== 3 && o.situacao === 3);
  if (normalizando.length) mudancas.push({ tipo: "previsao", ocorrencias: normalizando, titulo: "Abastecimento de água em normalização" });
  const previsao = atuais.filter(o => antes[o.id] && !normalizando.includes(o) && !comecaram.includes(o) && retrato(o).p && antes[o.id].p !== retrato(o).p);
  if (previsao.length) mudancas.push({ tipo: "previsao", ocorrencias: previsao });
  const maiores = atuais.filter(o => antes[o.id] && o.consumidores - antes[o.id].c >= 50 && o.consumidores >= antes[o.id].c * 1.5);
  if (maiores.length) mudancas.push({ tipo: "agravamento", ocorrencias: maiores });
  if (!atuais.length && Object.keys(antes).length) {
    mudancas.push({ tipo: "normalizado", ocorrencias: [], encerradas: Object.keys(antes).map(Number) });
  }
  return mudancas;
}

const guardar = (atuais, antes) => Object.fromEntries(atuais.map(o => {
  // O tamanho de referência só muda quando o aviso de agravamento é devido.
  const c = antes?.[o.id]?.c;
  const r = retrato(o);
  return [o.id, c !== undefined && !(r.c - c >= 50 && r.c >= c * 1.5) ? { ...r, c } : r];
}));

const enfileirar = (q, inscricao, a) => q(`
  insert into avisos (inscricao_id, chave, tipo, servico, titulo, linhas, ocorrencias, status, erro)
  values ($1, $2, $3, $4, $5, $6, $7, $8, $9) on conflict (inscricao_id, chave) do nothing returning id, codigo`,
[inscricao, a.chave, a.tipo, a.servico ?? null, a.titulo, JSON.stringify(a.linhas), a.ocorrencias ?? [], a.status ?? "pendente", a.erro ?? null]);

/** Lembrete devido agora para uma manutenção futura: o menor prazo escolhido que já foi alcançado. */
function lembreteDevido(o, prazos) {
  const horas = (new Date(o.inicio) - Date.now()) / HORA;
  const devido = [...prazos].sort((a, b) => a - b).find(h => horas <= h);
  return devido && horas > 0 ? { prazo: devido, chave: `lembrete|${o.id}|${new Date(o.inicio).getTime()}|${devido}` } : null;
}

async function abertasDaInscricao(servico, s) {
  if (servico === "energia") {
    const bairro = s.bairro || bairroAproximado(acharMunicipio(s.municipio), s.pontos);
    return energiaAberta().filter(o => atinge(o, s.municipio, s.pontos, bairro));
  }
  return consulta(`select o.* from ocorrencias o join ocorrencia_locais l on l.ocorrencia_id = o.id
    where l.escopo = $1 and l.fim is null and o.fim is null`, [escopoDoLocal(s.pontos)]);
}

/**
 * Compara a leitura que acabou de chegar com o último estado de cada inscrição.
 * `escopos` limita a água aos endereços lidos com sucesso: sem leitura não há conclusão.
 */
export async function avaliar(servico, escopos = null) {
  const inscricoes = await consulta("select * from inscricoes where confirmado and ativo");
  for (const s of inscricoes) {
    if (escopos && !escopos.has(escopoDoLocal(s.pontos))) continue;
    const atuais = await abertasDaInscricao(servico, s);
    await transacao(async q => {
      const [atual] = await q("select * from inscricoes where id = $1 and confirmado and ativo and revisao = $2 for update", [s.id, s.revisao]);
      if (!atual) return;
      const antes = atual.estado[servico] ?? null;
      const mudancas = compararEstado(servico, antes, atuais);
      const depois = guardar(atuais, antes);
      if (JSON.stringify(antes) !== JSON.stringify(depois)) {
        await q("update inscricoes set estado = jsonb_set(estado, array[$2], $3) where id = $1", [s.id, servico, JSON.stringify(depois)]);
      }
      const pausado = atual.pausado_ate && atual.pausado_ate > new Date();
      const agora = Date.now();
      if (!pausado) {
        for (const m of mudancas) {
          if (!atual.eventos.includes(m.tipo)) continue;
          await enfileirar(q, s.id, {
            chave: `${m.tipo}|${servico}|${agora}`, tipo: m.tipo, servico, titulo: m.titulo ?? await tituloDe(m.tipo),
            linhas: m.tipo === "normalizado"
              ? [`Não há mais interrupções de ${servico === "energia" ? "energia" : "água"} registradas para este local.`] : m.ocorrencias.map(descrever),
            ocorrencias: m.encerradas ?? m.ocorrencias.map(o => o.id),
          });
        }
      }
      if (!atual.eventos.includes("programada")) return;
      const recemAvisadas = new Set(mudancas.filter(m => m.tipo === "programada").flatMap(m => m.ocorrencias.map(o => o.id)));
      for (const o of atuais.filter(noFuturo)) {
        const devido = lembreteDevido(o, atual.lembretes);
        if (!devido) continue;
        // Na primeira leitura ou junto do primeiro aviso, o prazo já alcançado não vira um segundo aviso.
        const coberto = !antes || pausado || recemAvisadas.has(o.id);
        await enfileirar(q, s.id, {
          chave: devido.chave, tipo: "programada", servico, titulo: `Lembrete: manutenção em até ${devido.prazo}h`,
          linhas: [descrever(o)], ocorrencias: [o.id], ...(coberto && { status: "cancelado", erro: "Já avisado" }),
        });
      }
    });
  }
}

/** Avisa quem acompanha o bairro sobre uma concentração de relatos. */
export async function avisarRadar(alerta) {
  const internet = alerta.servico === "internet";
  const tipo = internet ? "falta_internet" : "comunidade";
  const inscricoes = await consulta(`select * from inscricoes where confirmado and ativo and municipio = $1 and $2 = any(eventos)
    and (pausado_ate is null or pausado_ate < now()) and ($3::text is null or operadora is null or operadora = $3)`,
  [alerta.municipio, tipo, alerta.operadora]);
  const nome = { energia: "energia", agua: "água", internet: `internet${alerta.nomeOperadora ? ` (${alerta.nomeOperadora})` : ""}` }[alerta.servico];
  for (const s of inscricoes) {
    const bairro = s.bairro || (s.tipo_local === "bairro" ? s.rua : bairroAproximado(acharMunicipio(s.municipio), s.pontos));
    if (bairro?.toUpperCase() !== alerta.bairro.toUpperCase()) continue;
    await enfileirar(consulta, s.id, {
      chave: `radar|${alerta.id}`, tipo, servico: alerta.servico, titulo: await tituloDe(tipo),
      linhas: [`${alerta.pessoas} pessoas relataram problema de ${nome} no seu bairro na última hora.`,
        "É um alerta da comunidade, ainda sem confirmação oficial."],
    });
  }
}

/* ---------------------------------- Resumo --------------------------------- */

/** Às 8h: resumo diário, e semanal às segundas. */
export async function gerarResumos(agora = new Date()) {
  const p = partesLocais(agora);
  if (p.hora < 8) return;
  const devidos = await consulta(`select * from inscricoes s where confirmado and ativo and (resumo = 'diario' or (resumo = 'semanal' and $1 = 1))
    and (pausado_ate is null or pausado_ate < now())
    and not exists (select 1 from avisos a where a.inscricao_id = s.id and a.chave = 'resumo|' || $2)`, [p.semana, p.dia]);
  for (const s of devidos) {
    const dias = s.resumo === "diario" ? 1 : 7;
    const local = { municipio: s.municipio, pontos: s.pontos, bairro: s.bairro || bairroAproximado(acharMunicipio(s.municipio), s.pontos) };
    const linhas = [];
    for (const servico of ["energia", "agua"]) {
      const lista = await ocorrenciasDoLocal(servico, local, agora - dias * 24 * HORA, agora.getTime());
      const nome = servico === "energia" ? "Energia" : "Água";
      linhas.push(lista.length
        ? `${nome}: ${lista.length} ${lista.length === 1 ? "interrupção" : "interrupções"}${lista.some(o => !o.fim) ? ", com uma em andamento" : ""}.`
        : `${nome}: nenhuma interrupção registrada.`);
    }
    await enfileirar(consulta, s.id, { chave: `resumo|${p.dia}`, tipo: "resumo",
      titulo: dias === 1 ? "Resumo das últimas 24 horas" : "Resumo da semana", linhas });
  }
}

export async function enviarTeste(dono, dados, chaveRua, canal) {
  const alvos = await consulta(`select * from inscricoes where controles && $1::text[] and confirmado and chave_rua = $2 and canal = $3`,
    [dono, chaveRua, canal]);
  if (!alvos.length) return null;
  // Um teste por canal a cada dois minutos.
  const janela = Math.floor(Date.now() / 120000);
  let novos = 0;
  for (const s of alvos) {
    novos += (await enfileirar(consulta, s.id, { chave: `teste|${janela}`, tipo: "teste", titulo: TITULOS.teste,
      linhas: ["TESTE: você pediu esta mensagem para conferir o canal. Não há nenhuma interrupção sendo informada aqui."] })).length;
  }
  return novos;
}

/* ----------------------------------- Fila ---------------------------------- */

/** Próximo instante em que a inscrição aceita mensagens; nulo se é agora. */
export function proximaJanela(s, agora = new Date()) {
  const permitido = data => {
    const { hora, semana } = partesLocais(data);
    const minuto = hora * 60 + data.getUTCMinutes();
    if (!s.dias.includes(semana)) return false;
    if (s.silencio_inicio == null) return true;
    const dentro = s.silencio_inicio < s.silencio_fim
      ? minuto >= s.silencio_inicio && minuto < s.silencio_fim
      : minuto >= s.silencio_inicio || minuto < s.silencio_fim;
    return !dentro;
  };
  if (permitido(agora)) return null;
  const passo = 5 * 60000;
  let t = Math.ceil(agora.getTime() / passo) * passo;
  for (let i = 0; i < (8 * 24 * 60) / 5; i++, t += passo) if (permitido(new Date(t))) return new Date(t);
  return new Date(t);
}

/** Motivo para não enviar mais este aviso, ou nulo. */
async function superado(a, s) {
  if (a.tipo === "teste" || a.tipo === "resumo") return null;
  if (!s.ativo) return "Avisos pausados";
  if (s.pausado_ate && s.pausado_ate > new Date()) return "Avisos pausados";
  if (!s.eventos.includes(a.tipo)) return "Evento desligado";
  if (a.tipo === "comunidade" || a.tipo === "falta_internet") {
    return await uma("select 1 from radar where id = $1 and fim is null", [Number(a.chave.split("|")[1])]) ? null : "Alerta encerrado";
  }
  const novo = await uma(`select 1 from avisos where inscricao_id = $1 and servico = $2 and id > $3 and status = 'pendente'
    and tipo not in ('comunidade', 'falta_internet')`, [s.id, a.servico, a.id]);
  if (novo) return "Substituído por aviso mais recente";
  const abertas = await uma("select count(*) as n from ocorrencias where id = any($1) and fim is null", [a.ocorrencias]);
  if (a.tipo === "normalizado") {
    if (Object.keys(s.estado[a.servico] ?? {}).length) return "Nova interrupção registrada";
    const anteriores = await consulta(`select status from avisos where inscricao_id = $1 and servico = $2 and id < $3 and tipo <> 'normalizado'
      and ocorrencias && $4 and erro is distinct from 'Já avisado'`, [s.id, a.servico, a.id, a.ocorrencias]);
    // Se a falta nem chegou a ser enviada, o retorno também não interessa.
    if (anteriores.length && !anteriores.some(x => ["aceito", "entregue"].includes(x.status))) return "A falta não chegou a ser avisada";
    return null;
  }
  return abertas.n ? null : "Interrupção encerrada antes do envio";
}

const linkDoLocal = s => {
  const qs = new URLSearchParams({ municipio: s.municipio, rua: s.rua, tipo: s.tipo_local });
  if (s.bairro) qs.set("bairro", s.bairro);
  qs.set("pts", s.pontos.map(p => p.join(",")).join(";"));
  return `${publicUrl()}/?${qs}`;
};

/** Devolve true se o provedor aceitou, false se o envio deixou de valer. */
async function entregar(a, s) {
  const cancelar = `${publicUrl()}/api/inscricoes/cancelar?token=${s.token}`;
  const link = linkDoLocal(s);
  const nome = rotulo(s);
  const assunto = `caiuai — ${nome}, ${s.municipio}: ${a.titulo}`;
  const corpo = [`${nome}, ${s.municipio} (PR)`, "", ...a.linhas, "", `Consulta: ${link}`, "",
    `Você recebe estes avisos porque ativou as atualizações em ${publicUrl()}.`, `Para cancelar: ${cancelar}`].join("\n");
  const vigente = async () => {
    const atual = await uma("select * from inscricoes where id = $1 and revisao = $2 and confirmado", [s.id, s.revisao]);
    return !!atual && !await superado(a, atual);
  };
  if (s.canal === "email") {
    return enviarEmail(s.destino, assunto, corpo, modeloEmail({
      titulo: a.titulo, local: { nome, municipio: s.municipio }, linhas: a.linhas, botao: "Consultar endereço", link,
      rodape: `<p style="margin:22px 0 0;text-align:center;font-size:13px">Você ativou os avisos para este local.<br><a style="color:#465875" href="${escapar(cancelar)}">Cancelar avisos por e-mail</a></p>`,
    }), vigente);
  }
  if (!await vigente()) return false;
  if (s.canal === "whatsapp") {
    await enviarWhatsapp(s.destino, `${assunto}\n\n${corpo}`);
    return true;
  }
  const assinatura = await uma("select * from push_assinaturas where endpoint = $1", [s.destino]);
  if (assinatura && await enviarPush(assinatura, { titulo: a.titulo, corpo: `${nome}, ${s.municipio}: ${a.linhas[0]}`, url: link, codigo: a.codigo })) return true;
  if (assinatura && Date.now() - assinatura.criada_em < ASSINATURA_NOVA) {
    throw Object.assign(new Error("Assinatura nova ainda não reconhecida pelo serviço de push"), { espera: 10 });
  }
  // O navegador descartou a assinatura: não há mais para onde enviar.
  await consulta("delete from inscricoes where canal = 'push' and destino = $1", [s.destino]);
  await consulta("delete from push_assinaturas where endpoint = $1", [s.destino]);
  return false;
}

async function processarUm() {
  const a = await uma(`
    update avisos set status = 'enviando', tentado_em = now(), tentativas = tentativas + 1
    where id = (select id from avisos where status = 'pendente' and proxima_em <= now() order by proxima_em, id limit 1 for update skip locked)
    returning *`);
  if (!a) return false;
  const concluir = (status, erro = null, proxima = null) => consulta(`
    update avisos set status = $2, erro = $3, proxima_em = coalesce($4, proxima_em), enviado_em = case when $2 = 'aceito' then now() else enviado_em end,
      tentativas = tentativas - $5 where id = $1 and status = 'enviando'`, [a.id, status, erro, proxima, proxima && !erro ? 1 : 0]);
  const s = await uma("select * from inscricoes where id = $1", [a.inscricao_id]);
  if (!s) return true;
  try {
    const motivo = await superado(a, s);
    if (motivo) {
      await concluir("cancelado", motivo);
      return true;
    }
    if (a.tipo !== "teste") {
      let espera = proximaJanela(s);
      if (!espera && s.intervalo_min) {
        const ultimo = await uma("select max(enviado_em) as em from avisos where inscricao_id = $1 and tipo <> 'teste'", [s.id]);
        const livre = ultimo.em && new Date(ultimo.em.getTime() + s.intervalo_min * 60000);
        if (livre > new Date()) espera = livre;
      }
      if (espera) {
        await concluir("pendente", null, espera);
        return true;
      }
    }
    await concluir(...(await entregar(a, s) ? ["aceito"] : ["cancelado", "Avisos alterados antes do envio"]));
  } catch (erro) {
    const espera = (a.tentativas === 1 && erro.espera) || ESPERAS[a.tentativas - 1];
    const detalhe = String(erro.message).slice(0, 200);
    if (espera) await concluir("pendente", detalhe, new Date(Date.now() + espera * 1000));
    else await concluir("falhou", detalhe);
    registrar("aviso", "envio_falhou", { aviso: a.id, canal: s.canal, tentativa: a.tentativas, final: !espera, erro: detalhe.replace(/\S+@\S+|\d{8,}/g, "•") });
  }
  return true;
}

let rodada = null;
/** Esvazia a fila com até quatro envios simultâneos. Chamadas durante uma rodada esperam por ela. */
export function processarFila() {
  rodada ??= (async () => {
    // Se o processo caiu no meio de um envio, não sabemos se a mensagem saiu. Repetir poderia duplicar.
    await consulta("update avisos set status = 'falhou', erro = 'Resultado do envio desconhecido' where status = 'enviando' and tentado_em < now() - interval '10 minutes'");
    await Promise.all(Array.from({ length: 4 }, async () => { while (await processarUm()); }));
  })().finally(() => { rodada = null; });
  return rodada;
}

/* ---------------------------------- Central -------------------------------- */

const CANAIS = { email: "E-mail", whatsapp: "WhatsApp", push: "Desktop" };

export async function central(dono, { servico = null, dias = 30, local = null } = {}) {
  const linhas = await consulta(`
    select a.id, a.tipo, a.servico, a.titulo, a.linhas, a.status, a.criado_em, a.enviado_em, a.entregue_em, a.lido_em, a.erro,
      s.canal, s.municipio, s.rua, s.tipo_local, s.bairro, s.pontos, s.chave_rua, a.tipo || a.titulo || a.ocorrencias::text || a.linhas::text as grupo
    from avisos a join inscricoes s on s.id = a.inscricao_id
    where s.controles && $1::text[] and a.status <> 'cancelado' and a.criado_em > now() - make_interval(days => $2)
      and ($3::text is null or a.servico = $3) and ($4::text is null or s.chave_rua = $4)
    order by a.criado_em desc, a.id desc limit 300`, [dono, dias, servico, local]);
  // O mesmo fato por canais diferentes vira um item só.
  const itens = [];
  for (const l of linhas) {
    const igual = itens.find(i => i.grupo === l.grupo && i.chave === l.chave_rua && !i.canais.some(c => c.canal === CANAIS[l.canal]) && Math.abs(new Date(i.em) - l.criado_em) < 5 * 60000);
    const item = igual ?? { ids: [], grupo: l.grupo, chave: l.chave_rua, tipo: l.tipo, servico: l.servico, titulo: l.titulo, linhas: l.linhas,
      em: l.criado_em.toISOString(), lido: true, canais: [],
      local: { municipio: l.municipio, rua: l.rua, tipo: l.tipo_local, bairro: l.bairro ?? undefined, pontos: l.pontos } };
    item.ids.push(l.id);
    item.lido &&= !!l.lido_em;
    item.canais.push({ canal: CANAIS[l.canal], status: l.status, em: l.entregue_em ?? l.enviado_em, erro: l.status === "falhou" ? "Não foi possível entregar" : null });
    if (!igual) itens.push(item);
  }
  return { itens: itens.map(({ grupo, ...i }) => i), naoLidas: itens.filter(i => !i.lido).length };
}

export async function marcarLidas(dono, ids) {
  await consulta(`update avisos a set lido_em = now() from inscricoes s where s.id = a.inscricao_id and s.controles && $1::text[]
    and a.lido_em is null and ($2::bigint[] is null or a.id = any($2))`, [dono, ids]);
}

/** O service worker confirma que a notificação chegou ao aparelho. */
export const confirmarEntrega = codigo => consulta(
  "update avisos set status = 'entregue', entregue_em = now(), enviado_em = coalesce(enviado_em, now()) where codigo = $1 and status in ('aceito', 'enviando')", [codigo]);

