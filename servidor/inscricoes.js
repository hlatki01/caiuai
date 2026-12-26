// Quem recebe avisos, por qual canal e com quais preferências.
import crypto from "node:crypto";
import { consulta, transacao, uma } from "./banco.js";
import { acharMunicipio, geocodificarEsri, normalizarPontos } from "./enderecos.js";
import { chavesVapid, emailConfigurado, endpointValido, enviarEmail, enviarWhatsapp, modeloEmail, publicUrl, whatsappConfigurado } from "./envio.js";
import { compacto } from "./util.js";

const LIMITE_INSCRICOES = 20000;
export const NOMES_CANAIS = { email: "E-mail", whatsapp: "WhatsApp", push: "Desktop" };
export const EVENTOS = ["falta_energia", "falta_agua", "falta_internet", "normalizado", "previsao", "programada", "agravamento", "comunidade"];
const PADRAO_PUSH = ["falta_energia", "falta_agua", "normalizado", "previsao", "programada", "comunidade"];
const PREFERENCIAS = "operadora, eventos, silencio_inicio, silencio_fim, dias, intervalo_min, resumo, lembretes";

const aleatorio = () => crypto.randomBytes(32).toString("hex");

function normalizarEmail(valor) {
  const email = String(valor || "").trim().toLowerCase();
  if (!email) return null;
  if (email.length > 254 || /[,;<>"]/u.test(email) || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return undefined;
  return email;
}
export { normalizarEmail };

function normalizarWhatsapp(valor) {
  let digitos = String(valor || "").replace(/\D/g, "");
  if (!digitos) return null;
  if (digitos.length === 10 || digitos.length === 11) digitos = `55${digitos}`;
  return /^55\d{10,11}$/.test(digitos) ? digitos : undefined;
}

export const chaveDaRua = (municipio, tipoLocal, rua) => `${compacto(municipio)}|${tipoLocal}|${compacto(rua)}`;

/* ------------------------------ Quem controla ----------------------------- */

// Uma inscrição pode ser gerenciada no navegador de origem, no que confirmou e pela conta.
// `chaves` traz primeiro a do navegador e, se houver sessão, a da conta.
const DO_DONO = "(controles && $1::text[] and (expira is null or expira > now()))";
// A confirmação acrescenta o navegador que abriu o link por último: só ele pode copiar o canal.
const podeCopiar = (s, [navegador, conta]) => s.confirmado && (s.controles.at(-1) === navegador || (!!conta && s.controles.includes(conta)));

const paraNavegador = (s, dono) => ({
  municipio: s.municipio, rua: s.rua, tipo: s.tipo_local, bairro: s.bairro ?? undefined,
  pontos: s.tipo_local === "bairro" ? s.pontos : undefined,
  canal: NOMES_CANAIS[s.canal], ativo: s.ativo, pendente: !s.confirmado, copiavel: podeCopiar(s, dono),
  pausadoAte: s.pausado_ate,
  preferencias: { eventos: s.eventos, operadora: s.operadora, silencioInicio: s.silencio_inicio, silencioFim: s.silencio_fim, dias: s.dias,
    intervaloMin: s.intervalo_min, resumo: s.resumo, lembretes: s.lembretes },
});

export async function meusAvisos(dono) {
  return (await consulta(`select * from inscricoes where ${DO_DONO} order by solicitado_em nulls first, id`, [dono]))
    .map(s => paraNavegador(s, dono));
}

/* ------------------------------- Preferências ------------------------------ */

const inteiroEntre = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const listaDe = (v, valido) => Array.isArray(v) && v.length <= 10 && v.every(valido) && new Set(v).size === v.length;

/** Valida as preferências recebidas. Devolve null se algo estiver fora do esperado. */
export function lerPreferencias(p) {
  if (!p || typeof p !== "object") return null;
  const silencio = (p.silencioInicio == null && p.silencioFim == null) ||
    (inteiroEntre(p.silencioInicio, 0, 1439) && inteiroEntre(p.silencioFim, 0, 1439) && p.silencioInicio !== p.silencioFim);
  if (!silencio || !listaDe(p.eventos, e => EVENTOS.includes(e)) || !listaDe(p.dias, d => inteiroEntre(d, 0, 6)) || !p.dias.length ||
      !inteiroEntre(p.intervaloMin, 0, 1440) || !["nenhum", "diario", "semanal"].includes(p.resumo) ||
      !listaDe(p.lembretes, h => [24, 6, 1].includes(h)) || (p.operadora != null && !/^[a-z0-9-]{1,60}$/.test(p.operadora))) return null;
  return [p.operadora ?? null, p.eventos, p.silencioInicio ?? null, p.silencioFim ?? null, p.dias, p.intervaloMin, p.resumo, p.lembretes];
}

/* ----------------------------- Gerenciar avisos ---------------------------- */

const CANAL_POR_NOME = Object.fromEntries(Object.entries(NOMES_CANAIS).map(([k, v]) => [v, k]));

/** pausar, retomar, remover ou configurar os canais de um local (ou de todos, sem `municipio`). */
export async function alterarAvisos(dados, dono) {
  if (!["pausar", "retomar", "remover", "configurar"].includes(dados.acao)) return null;
  const canal = dados.canal === undefined ? null : CANAL_POR_NOME[dados.canal];
  if (canal === undefined) return null;
  let chave = null;
  if (dados.municipio !== undefined || dados.todos !== true) {
    const municipio = acharMunicipio(dados.municipio || "");
    const nome = String(dados.nome || "").trim().slice(0, 120);
    if (!municipio || !nome) return null;
    chave = chaveDaRua(municipio.nome, dados.tipoLocal === "bairro" ? "bairro" : "rua", nome);
  }
  let ate = null;
  if (dados.acao === "pausar" && dados.horas !== undefined) {
    if (!inteiroEntre(dados.horas, 1, 24 * 90)) return null;
    ate = new Date(Date.now() + dados.horas * 3600000);
  }
  const preferencias = dados.acao === "configurar" ? lerPreferencias(dados.preferencias) : null;
  if (dados.acao === "configurar" && !preferencias) return null;

  const alvo = `${DO_DONO} and ($2::text is null or chave_rua = $2) and ($3::text is null or canal = $3)`;
  const base = [dono, chave, canal];
  const vinculados = await transacao(async q => {
    const total = (await q(`select id from inscricoes where ${alvo} for update`, base)).length;
    if (dados.acao === "remover") await q(`delete from inscricoes where ${alvo}`, base);
    else if (dados.acao === "configurar") {
      await q(`update inscricoes set (${PREFERENCIAS}) = ((select id from operadoras where id = $4), $5, $6, $7, $8, $9, $10, $11) where ${alvo}`, [...base, ...preferencias]);
    } else if (ate) {
      await q(`update inscricoes set pausado_ate = $4 where ${alvo} and confirmado`, [...base, ate]);
    } else {
      // Pausar um pedido ainda não confirmado é desistir dele.
      if (dados.acao === "pausar") await q(`delete from inscricoes where ${alvo} and not confirmado`, base);
      const ativo = dados.acao === "retomar";
      await q(`update inscricoes set pausado_ate = null where ${alvo} and $4::boolean`, [...base, ativo]);
      // Ao retomar, a próxima leitura volta a ser só referência.
      await q(`update inscricoes set ativo = $4, revisao = revisao + 1, estado = '{}' where ${alvo} and confirmado and ativo <> $4`, [...base, ativo]);
    }
    return total;
  });
  return { canais: await meusAvisos(dono), vinculados };
}

/* ---------------------------------- Local --------------------------------- */

async function prepararLocal(dados) {
  const municipio = acharMunicipio(dados.municipio || "");
  if (!municipio) return { status: 400, erro: "Escolha um município do Paraná." };
  const rua = String(dados.rua || "").trim().slice(0, 120);
  if (!rua) return { status: 400, erro: "Informe a rua ou o bairro." };
  const tipoLocal = dados.tipoLocal === "bairro" ? "bairro" : "rua";
  const bairro = String(dados.bairro || "").trim().slice(0, 80) || null;
  let pontos = normalizarPontos(dados.pontos);
  if (!pontos.length && tipoLocal === "bairro") {
    const b = municipio.bairros.find(x => compacto(x.bairro) === compacto(bairro || rua));
    if (b) pontos = [[b.lat, b.lon]];
  }
  if (!pontos.length) {
    let geo;
    try {
      geo = await geocodificarEsri(String(dados.texto || rua).slice(0, 180).trim(), dados.magicKey || null, municipio);
    } catch {
      return { status: 502, erro: "O serviço de busca de endereços não respondeu. Tente novamente em instantes." };
    }
    if (!geo) return { status: 404, erro: `Não encontrei essa rua em ${municipio.nome}. Confira o nome e tente de novo.` };
    pontos = geo.pontos;
  }
  return { local: { chave: chaveDaRua(municipio.nome, tipoLocal, rua), tipoLocal, municipio: municipio.nome, rua, bairro, pontos } };
}

const inserir = (q, local, dono, extra) => {
  const linha = { id: crypto.randomUUID(), chave_rua: local.chave, tipo_local: local.tipoLocal, municipio: local.municipio,
    rua: local.rua, bairro: local.bairro, pontos: JSON.stringify(local.pontos), controles: dono, solicitado_em: new Date(), ...extra };
  const nomes = Object.keys(linha);
  return q(`insert into inscricoes (${nomes.join(", ")}) values (${nomes.map((_, i) => `$${i + 1}`).join(", ")}) returning *`, Object.values(linha));
};
const cheio = async q => (await q("select count(*) as n from inscricoes"))[0].n >= LIMITE_INSCRICOES;

/* ---------------------------------- Copiar -------------------------------- */

export async function copiarAvisos(dados, dono) {
  const o = dados.origem || {};
  const origem = acharMunicipio(o.municipio || "") && chaveDaRua(acharMunicipio(o.municipio).nome, o.tipoLocal === "bairro" ? "bairro" : "rua", o.nome);
  const destino = acharMunicipio(dados.municipio || "") && chaveDaRua(acharMunicipio(dados.municipio).nome, dados.tipoLocal === "bairro" ? "bairro" : "rua", dados.rua);
  if (!origem || !destino || origem === destino) return { status: 400, erro: "Escolha dois locais diferentes." };
  const indisponivel = { status: 409, erro: "Não há canais confirmados neste navegador para copiar desse local." };
  const daOrigem = async q => (await q(`select * from inscricoes where ${DO_DONO} and chave_rua = $2 and confirmado`, [dono, origem]))
    .filter(s => podeCopiar(s, dono));
  if (!(await daOrigem(consulta)).length) return indisponivel;
  const preparo = await prepararLocal(dados);
  if (preparo.erro) return preparo;
  // Releia depois da geocodificação e grave todos os canais juntos.
  return transacao(async q => {
    const fontes = await daOrigem(q);
    if (!fontes.length) return indisponivel;
    if (await cheio(q)) return { status: 409, erro: "Limite de inscrições atingido." };
    for (const f of fontes) {
      const preferencias = Object.fromEntries(PREFERENCIAS.split(", ").map(c => [c, f[c]]));
      const [atual] = await q("select * from inscricoes where canal = $1 and destino = $2 and chave_rua = $3 for update", [f.canal, f.destino, destino]);
      if (atual && (!atual.expira || atual.expira > new Date()) && (!atual.confirmado || !atual.controles.some(c => dono.includes(c)))) {
        throw Object.assign(new Error("conflito"), { resposta: { status: 409, erro: "Já existe uma inscrição pendente ou de outro navegador no destino. Confira seus avisos." } });
      }
      if (atual?.confirmado) {
        await q(`update inscricoes set (${PREFERENCIAS}) = ($2, $3, $4, $5, $6, $7, $8, $9),
          revisao = revisao + (ativo <> $10)::int, estado = case when ativo <> $10 then '{}'::jsonb else estado end, ativo = $10 where id = $1`,
        [atual.id, ...Object.values(preferencias), f.ativo]);
        continue;
      }
      if (atual) await q("delete from inscricoes where id = $1", [atual.id]);
      await inserir(q, preparo.local, dono, { canal: f.canal, destino: f.destino, controles: [...dono].reverse(), confirmado: true, confirmado_em: new Date(), ativo: f.ativo,
        token: aleatorio(), aceite_em: f.aceite_em, aceite_versao: f.aceite_versao, ...preferencias });
    }
    return null;
  }).catch(erro => {
    if (erro.resposta) return erro.resposta;
    throw erro;
  }).then(async erro => erro ?? { status: 200, corpo: { canais: await meusAvisos(dono) } });
}

/* --------------------------------- Inscrever ------------------------------- */

/** Data da política em vigor. Muda junto com a data no início de src/paginas/Textos.tsx. */
export const VERSAO_DO_ACEITE = "2026-12-26";
export const SEM_ACEITE = { status: 400, erro: "Aceite a política de privacidade e os termos de uso para continuar. Se a opção não aparece, atualize a página." };

export async function criarInscricao(dados, dono) {
  const email = normalizarEmail(dados.email);
  if (email === undefined) return { status: 400, erro: "Informe um e-mail válido." };
  const whatsapp = normalizarWhatsapp(dados.whatsapp);
  if (whatsapp === undefined) return { status: 400, erro: "Informe um WhatsApp com DDD, ex.: (42) 99999-9999." };
  if (!email && !whatsapp) return { status: 400, erro: "Informe um e-mail, um WhatsApp ou os dois." };
  if (dados.aceite !== true) return SEM_ACEITE;
  const preparo = await prepararLocal(dados);
  if (preparo.erro) return preparo;
  const pedidos = [];
  if (email) pedidos.push(solicitarCanal(preparo.local, dono, "email", email, emailConfigurado()));
  if (whatsapp) pedidos.push(solicitarCanal(preparo.local, dono, "whatsapp", whatsapp, whatsappConfigurado()));
  const resultados = await Promise.all(pedidos);
  const mensagem = resultados.filter(r => !r.erro).map(r => r.mensagem).join(" ");
  const aviso = resultados.filter(r => r.erro).map(r => r.mensagem).join(" ");
  if (!mensagem) return { status: 503, erro: aviso };
  return { status: 202, corpo: { ok: true, mensagem, aviso } };
}

async function solicitarCanal(local, dono, canal, destino, configurado) {
  const nome = NOMES_CANAIS[canal];
  if (!configurado) return { erro: true, mensagem: `${nome} indisponível no servidor.` };
  const codigo = aleatorio();
  const pedido = await transacao(async q => {
    await q("select pg_advisory_xact_lock(hashtext($1))", [`${canal}|${destino}`]);
    await q("delete from inscricoes where expira <= now()");
    const doDestino = await q("select chave_rua, confirmado, solicitado_em from inscricoes where canal = $1 and destino = $2", [canal, destino]);
    if (doDestino.some(s => s.chave_rua === local.chave && s.confirmado)) {
      return { mensagem: `${nome} já cadastrado. Confira o estado em Meus locais.` };
    }
    if (doDestino.some(s => s.solicitado_em > new Date(Date.now() - 60000) && !s.confirmado)) {
      return { erro: true, mensagem: `${nome} solicitado recentemente. Aguarde um minuto antes de tentar novamente.` };
    }
    if (await cheio(q)) return { erro: true, mensagem: "Limite de inscrições atingido." };
    await q("delete from inscricoes where canal = $1 and destino = $2 and chave_rua = $3", [canal, destino, local.chave]);
    await inserir(q, local, dono, { canal, destino, controles: [dono[0]], codigo, expira: new Date(Date.now() + 30 * 60000),
      aceite_em: new Date(), aceite_versao: VERSAO_DO_ACEITE });
  });
  if (pedido) return pedido;
  const link = `${publicUrl()}/api/inscricoes/confirmar?token=${codigo}`;
  const texto = `Confirme seus avisos do CaiuAI em ${local.municipio} em até 30 minutos. Confira o endereço antes de confirmar. Se não solicitou, ignore esta mensagem.\n${link}`;
  try {
    if (canal === "whatsapp") await enviarWhatsapp(destino, texto);
    else {
      const html = modeloEmail({ titulo: "Confirme seus avisos", local: { nome: rotulo(local), municipio: local.municipio },
        linhas: ["Confira o endereço e confirme em até 30 minutos para receber avisos de interrupção e retorno de energia ou água.",
          "Se você não fez este pedido, ignore esta mensagem."], botao: "Confirmar avisos", link });
      const vigente = async () => !!await uma("select 1 from inscricoes where codigo = $1 and expira > now()", [codigo]);
      if (!await enviarEmail(destino, "CaiuAI — Confirme seus avisos", texto, html, vigente)) {
        return { erro: true, mensagem: "A solicitação de e-mail não está mais válida." };
      }
    }
    return { mensagem: `${nome} enviado. Abra o link e confirme em até 30 minutos.` };
  } catch {
    await consulta("delete from inscricoes where codigo = $1", [codigo]);
    return { erro: true, mensagem: `Falha ao enviar a confirmação por ${nome}. Tente novamente.` };
  }
}

export const rotulo = l => ((l.tipoLocal ?? l.tipo_local) === "bairro" ? `Bairro ${l.rua}` : l.rua);

/** Links das mensagens. O GET só mostra a página; quem muda algo é o POST do botão. */
export async function inscricaoPeloLink(token, confirmar) {
  if (!/^[a-f0-9]{64}$/.test(token || "")) return null;
  return uma(confirmar ? "select * from inscricoes where codigo = $1 and expira > now()" : "select * from inscricoes where token = $1", [token]);
}
export async function confirmarInscricao(id, dono) {
  return uma(`update inscricoes set codigo = null, expira = null, confirmado = true, confirmado_em = now(), ativo = true, token = $2,
    controles = $4::text[] || array_append(array_remove(controles, $3), $3) where id = $1 and codigo is not null and expira > now() returning *`,
  [id, aleatorio(), dono[0], dono.slice(1)]);
}
export const cancelarInscricao = id => consulta("delete from inscricoes where id = $1", [id]);

/* ---------------------------------- Push ---------------------------------- */

export async function assinarPush(dados, dono) {
  const { endpoint, keys } = dados.assinatura || {};
  if (!endpointValido(endpoint) || !/^[\w-]{80,100}={0,2}$/.test(keys?.p256dh || "") || !/^[\w-]{16,32}={0,2}$/.test(keys?.auth || "")) {
    return { status: 400, erro: "Este navegador enviou uma assinatura de notificação inválida." };
  }
  const preparo = await prepararLocal(dados);
  if (preparo.erro) return preparo;
  await transacao(async q => {
    await q(`insert into push_assinaturas (endpoint, p256dh, auth) values ($1, $2, $3)
      on conflict (endpoint) do update set p256dh = $2, auth = $3`, [endpoint, keys.p256dh, keys.auth]);
    const [atual] = await q("select id from inscricoes where canal = 'push' and destino = $1 and chave_rua = $2 for update", [endpoint, preparo.local.chave]);
    if (atual) {
      await q(`update inscricoes set ativo = true, pausado_ate = null, revisao = revisao + (not ativo)::int, controles = $2,
        estado = case when ativo then estado else '{}'::jsonb end where id = $1`, [atual.id, [dono[0]]]);
    } else {
      await inserir(q, preparo.local, dono, { canal: "push", destino: endpoint, controles: [dono[0]], confirmado: true, confirmado_em: new Date(), ativo: true,
        token: aleatorio(), eventos: PADRAO_PUSH });
    }
  });
  return { status: 200, corpo: { canais: await meusAvisos(dono) } };
}

/** O navegador trocou a assinatura: leva os locais da antiga para a nova. */
export async function renovarPush(dados) {
  const { endpoint, keys } = dados.nova || {};
  if (!endpointValido(endpoint) || !keys?.p256dh || !keys?.auth || typeof dados.antiga !== "string") return false;
  return transacao(async q => {
    if (!(await q("select 1 from push_assinaturas where endpoint = $1", [dados.antiga])).length) return false;
    await q("insert into push_assinaturas (endpoint, p256dh, auth) values ($1, $2, $3) on conflict (endpoint) do update set p256dh = $2, auth = $3",
      [endpoint, keys.p256dh, keys.auth]);
    await q("update inscricoes a set destino = $2 where canal = 'push' and destino = $1 and not exists (select 1 from inscricoes b where b.canal = 'push' and b.destino = $2 and b.chave_rua = a.chave_rua)", [dados.antiga, endpoint]);
    await q("delete from inscricoes where canal = 'push' and destino = $1", [dados.antiga]);
    await q("delete from push_assinaturas where endpoint = $1", [dados.antiga]);
    return true;
  });
}
export const chavePublicaPush = async () => (await chavesVapid()).publicKey;
