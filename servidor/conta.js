// Conta opcional, por link no e-mail, só para levar locais e avisos a outros aparelhos.
import crypto from "node:crypto";
import { consulta, transacao, uma } from "./banco.js";
import { emailConfigurado, enviarEmail, modeloEmail, publicUrl } from "./envio.js";
import { gravarCookie, hash, lerCookie } from "./http.js";
import { normalizarEmail, SEM_ACEITE, VERSAO_DO_ACEITE } from "./inscricoes.js";

const VALIDADE = 180 * 86400;
const ICONES = ["casa", "trabalho", "empresa", "familia", "escola", "local"];
export const chaveDaConta = id => `conta:${id}`;

export async function sessao(req) {
  const segredo = lerCookie(req, "caiuai-conta");
  return segredo && uma("select c.* from conta_sessoes s join contas c on c.id = s.conta_id where s.hash = $1 and s.expira > now()", [hash(segredo)]);
}

export async function pedirLink(dados) {
  const email = normalizarEmail(dados.email);
  if (!email) return { status: 400, erro: "Informe um e-mail válido." };
  if (dados.aceite !== true) return SEM_ACEITE;
  if (!emailConfigurado()) return { status: 503, erro: "E-mail indisponível no servidor." };
  const segredo = crypto.randomBytes(32).toString("hex");
  const h = hash(segredo);
  const recente = await uma("select 1 from conta_links where email = $1 and expira > now() + interval '14 minutes'", [email]);
  if (recente) return { status: 429, erro: "Já enviamos um link há pouco. Aguarde um minuto para pedir outro." };
  await consulta("insert into conta_links (hash, email, expira, aceite_versao) values ($1, $2, now() + interval '15 minutes', $3)", [h, email, VERSAO_DO_ACEITE]);
  const link = `${publicUrl()}/api/conta/confirmar?token=${segredo}`;
  const linhas = ["Use o botão abaixo para entrar neste aparelho. O link vale por 15 minutos e só funciona uma vez.", "Se você não pediu este acesso, ignore esta mensagem."];
  try {
    await enviarEmail(email, "CaiuAI — Seu link de acesso", `${linhas.join("\n")}\n${link}`,
      modeloEmail({ titulo: "Entrar no CaiuAI", linhas, botao: "Entrar", link }), async () => true);
  } catch {
    await consulta("delete from conta_links where hash = $1", [h]);
    return { status: 503, erro: "Não foi possível enviar o e-mail agora. Tente novamente." };
  }
  return { status: 202, corpo: { ok: true } };
}

const LINK = /^[a-f0-9]{64}$/;
export const linkValido = async token => LINK.test(token || "") &&
  !!await uma("select 1 from conta_links where hash = $1 and expira > now()", [hash(token)]);

/** Troca o link por uma sessão e traz os avisos confirmados neste navegador para a conta. */
export async function entrar(token, dono, res) {
  if (!LINK.test(token || "")) return false;
  const segredo = crypto.randomBytes(32).toString("hex");
  const feito = await transacao(async q => {
    const [l] = await q("delete from conta_links where hash = $1 and expira > now() returning email, aceite_versao", [hash(token)]);
    if (!l) return false;
    const [conta] = await q("insert into contas (email, aceite_em, aceite_versao) values ($1, now(), $2) on conflict (email) do update set ultimo_acesso = now(), aceite_em = now(), aceite_versao = $2 returning id", [l.email, l.aceite_versao]);
    await q("insert into conta_sessoes (hash, conta_id, expira) values ($1, $2, now() + make_interval(secs => $3))", [hash(segredo), conta.id, VALIDADE]);
    // Só o navegador que confirmou o canal o leva para a conta: quem apenas digitou o e-mail de outra pessoa, não.
    await q(`update inscricoes set controles = array_append(array_prepend($2, array_remove(controles, $1)), $1)
      where confirmado and canal <> 'push' and controles[cardinality(controles)] = $1 and not controles @> array[$2::text]`, [dono, chaveDaConta(conta.id)]);
    return true;
  });
  if (feito) gravarCookie(res, "caiuai-conta", segredo, VALIDADE);
  return feito;
}

export async function sair(req, res) {
  const segredo = lerCookie(req, "caiuai-conta");
  if (segredo) await consulta("delete from conta_sessoes where hash = $1", [hash(segredo)]);
  gravarCookie(res, "caiuai-conta", "", 0);
}

/* ------------------------------ Locais salvos ----------------------------- */

const texto = (v, max) => typeof v === "string" && v.length > 0 && v.length <= max;
function lerLocal(l) {
  if (!l || !texto(l.id, 260) || !texto(l.municipio, 80) || !texto(l.rua, 120)) return null;
  const pontos = Array.isArray(l.pontos) && l.pontos.length <= 20 && l.pontos.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)) ? l.pontos : undefined;
  return {
    id: l.id, municipio: l.municipio, rua: l.rua, tipo: l.tipo === "bairro" ? "bairro" : "rua", pontos,
    ...(texto(l.bairro, 80) && { bairro: l.bairro }), ...(texto(l.texto, 180) && { texto: l.texto }), ...(texto(l.magicKey, 500) && { magicKey: l.magicKey }),
    ...(texto(l.apelido, 40) && { apelido: l.apelido }), ...(ICONES.includes(l.icone) && { icone: l.icone }), ...(l.favorito === true && { favorito: true }),
  };
}

/** Grava a lista se ninguém mudou desde `revisao`; senão devolve a atual para o navegador juntar. */
export async function gravarLocais(conta, dados) {
  if (!Array.isArray(dados.locais) || dados.locais.length > 50 || !Number.isInteger(dados.revisao)) return { status: 400, erro: "Lista de locais inválida." };
  const locais = dados.locais.map(lerLocal);
  if (locais.includes(null)) return { status: 400, erro: "Lista de locais inválida." };
  const nova = await uma("update contas set locais = $2, revisao = revisao + 1 where id = $1 and revisao = $3 returning locais, revisao",
    [conta.id, JSON.stringify(locais), dados.revisao]);
  if (nova) return { status: 200, corpo: nova };
  return { status: 200, corpo: { conflito: true, ...await uma("select locais, revisao from contas where id = $1", [conta.id]) } };
}

/* ------------------------------ Dados pessoais ---------------------------- */

export async function exportar(chaves, conta, dispositivo) {
  const [inscricoes, avisos, relatos, votos, sintomas] = await Promise.all([
    consulta(`select canal, case when canal = 'push' then null else destino end as destino, municipio, rua, tipo_local, bairro, pontos, ativo, confirmado, confirmado_em, solicitado_em, aceite_em, aceite_versao,
      eventos, silencio_inicio, silencio_fim, dias, intervalo_min, resumo, lembretes, pausado_ate, operadora from inscricoes where controles && $1::text[]
      and (canal = 'push' or (confirmado and (controles[cardinality(controles)] = $2 or controles && $3::text[])))`, [chaves, chaves[0], chaves.slice(1)]),
    consulta(`select a.titulo, a.linhas, a.status, a.criado_em, a.enviado_em, a.lido_em from avisos a join inscricoes i on i.id = a.inscricao_id
      where i.controles && $1::text[] order by a.criado_em desc`, [chaves]),
    consulta(`select r.servico, r.municipio, r.bairro, r.inicio, r.fim, c.em as confirmado_em from relato_confirmacoes c join relatos r on r.id = c.relato_id where c.dispositivo = $1`, [dispositivo]),
    consulta("select relato_id, voto from relato_votos where dispositivo = $1", [dispositivo]),
    consulta("select local, servico, sintoma, em from sintoma_votos where dispositivo = $1", [dispositivo]),
  ]);
  return { geradoEm: new Date().toISOString(), conta: conta && { email: conta.email, criadaEm: conta.criada_em, aceiteEm: conta.aceite_em, aceiteVersao: conta.aceite_versao, locais: conta.locais },
    inscricoes, avisos, relatos, votos, sintomas };
}

/** Apaga tudo que está ligado a este navegador e, se houver sessão, à conta. Relatos ficam, sem autoria. */
export async function excluir(chaves, conta, dispositivo) {
  await transacao(async q => {
    await q("delete from inscricoes where controles && $1::text[]", [chaves]);
    for (const tabela of ["relato_confirmacoes", "relato_votos", "relato_voltou", "sintoma_votos"]) {
      await q(`delete from ${tabela} where dispositivo = $1`, [dispositivo]);
    }
    if (conta) {
      await q("delete from conta_links where email = $1", [conta.email]);
      await q("delete from contas where id = $1", [conta.id]);
    }
  });
}
