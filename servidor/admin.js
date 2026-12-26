// Painel administrativo: senha gerada pelo servidor, dois papéis e registro de tudo que é alterado.
import crypto from "node:crypto";
import { promisify } from "node:util";
import { numerosDeAcesso } from "./acessos.js";
import { numerosDeEnvio } from "./envios.js";
import { processarFila, TITULOS } from "./avisos.js";
import { consulta, transacao, uma } from "./banco.js";
import { limiarRadar } from "./comunidade.js";
import { emailConfigurado, enviarEmail, enviarPush, enviarWhatsapp, modeloEmail, publicUrl, whatsappConfigurado } from "./envio.js";
import { gravarCookie, hash, lerCookie } from "./http.js";
import { registrar } from "./util.js";

const scrypt = promisify(crypto.scrypt);
const DURACAO = 8 * 3600;
const COOKIE = "caiuai-admin";

/* ------------------------------- Credenciais ------------------------------ */

async function hashDaSenha(senha, sal = crypto.randomBytes(16).toString("hex")) {
  return `${sal}:${(await scrypt(senha.normalize("NFKC"), sal, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })).toString("hex")}`;
}
async function senhaConfere(senha, salva) {
  const calculada = await hashDaSenha(senha, salva.split(":")[0]);
  return crypto.timingSafeEqual(Buffer.from(calculada), Buffer.from(salva));
}

/** Cria a pessoa ou troca a senha dela, encerrando as sessões. A senha só aparece aqui. */
export async function criarAdmin(nome, papel) {
  if (!/^[a-z0-9._-]{3,30}$/.test(nome || "") || !["admin", "moderador"].includes(papel)) throw new Error("Use: node servidor/criar-admin.js <nome> <admin|moderador>");
  const senha = crypto.randomBytes(15).toString("base64url");
  const { id } = await uma(`insert into admins (nome, senha, papel) values ($1, $2, $3)
    on conflict (nome) do update set senha = $2, papel = $3 returning id`, [nome, await hashDaSenha(senha), papel]);
  await consulta("delete from admin_sessoes where admin_id = $1", [id]);
  await auditar(nome, "credencial_criada", { papel, origem: "terminal" });
  return { nome, senha };
}

/* --------------------------------- Sessão --------------------------------- */

const auditar = (admin, acao, detalhe = {}, q = consulta) => q("insert into auditoria (admin, acao, detalhe) values ($1, $2, $3)", [admin, acao, detalhe]);

let falsa;
export async function entrar(dados, res) {
  const nome = String(dados.nome || "").trim().toLowerCase().slice(0, 30);
  const a = await uma("select * from admins where nome = $1", [nome]);
  // Nome inexistente gasta o mesmo tempo, para não revelar quem tem acesso.
  const certa = await senhaConfere(String(dados.senha || "").slice(0, 200), a?.senha ?? (falsa ??= await hashDaSenha(crypto.randomUUID())));
  if (!a || !certa) {
    if (a) await auditar(nome, "acesso_negado");
    return { status: 401, erro: "Nome ou senha incorretos." };
  }
  const segredo = crypto.randomBytes(32).toString("hex");
  await consulta("insert into admin_sessoes (hash, admin_id, expira) values ($1, $2, now() + make_interval(secs => $3))", [hash(segredo), a.id, DURACAO]);
  gravarCookie(res, COOKIE, segredo, DURACAO, "Strict");
  await auditar(nome, "entrou");
  return { status: 200, corpo: { nome, papel: a.papel } };
}

const quem = async req => {
  const segredo = lerCookie(req, COOKIE);
  return segredo && uma("select a.nome, a.papel, s.hash from admin_sessoes s join admins a on a.id = s.admin_id where s.hash = $1 and s.expira > now()", [hash(segredo)]);
};

/* ---------------------------------- Leitura ------------------------------- */

const mascarar = (canal, destino) => (canal === "email" ? destino.replace(/^(.).*(@.*)$/, "$1•••$2") : canal === "whatsapp" ? `•••${destino.slice(-4)}` : "este aparelho");

async function resumo() {
  const [fontes, fila, inscricoes, contagens, config] = await Promise.all([
    consulta("select fonte, ultima_ok, ultima_tentativa, falhas_seguidas, duracao_ms, erro from fontes order by fonte"),
    consulta(`select i.canal, a.status, count(*) as n from avisos a join inscricoes i on i.id = a.inscricao_id where a.criado_em > now() - interval '7 days' group by 1, 2 order by 1, 2`),
    consulta("select canal, count(*) filter (where confirmado and ativo) as ativas, count(*) filter (where confirmado and not ativo) as pausadas, count(*) filter (where not confirmado) as pendentes from inscricoes group by 1 order by 1"),
    uma(`select (select count(*) from ocorrencias where fim is null) as ocorrencias, (select count(*) from contas) as contas, (select count(*) from radar where fim is null) as radar,
      (select count(*) from operadoras where not aprovada) as operadoras, pg_database_size(current_database()) as banco`),
    uma("select valor from configuracoes where chave = 'ultimo_backup'"),
  ]);
  return { fontes, fila, inscricoes, ...contagens, backup: config?.valor ?? null, email: emailConfigurado(), whatsapp: whatsappConfigurado(), memoria: process.memoryUsage().rss, desde: new Date(Date.now() - process.uptime() * 1000) };
}

const LEITURAS = {
  resumo,
  acessos: q => numerosDeAcesso(q.get("dias")),
  envios: q => numerosDeEnvio(q.get("dias")),
  avisos: async () => (await consulta(`select a.id, a.tipo, a.titulo, a.status, a.tentativas, a.erro, a.criado_em, a.proxima_em, i.canal, i.destino, i.municipio
    from avisos a join inscricoes i on i.id = a.inscricao_id where a.status in ('falhou', 'pendente', 'enviando') order by a.criado_em desc limit 100`))
    .map(a => ({ ...a, destino: mascarar(a.canal, a.destino) })),
  relatos: () => consulta(`select r.id, r.servico, r.inicio, r.fim, r.municipio, r.bairro, r.problema, r.oculto, o.nome as operadora, coalesce(l.nome, r.bairro) as local,
      (select count(*) from relato_confirmacoes c where c.relato_id = r.id) as pessoas, (select count(*) from relato_votos v where v.relato_id = r.id and voto = 'baixo') as contestacoes
    from relatos r left join operadoras o on o.id = r.operadora left join comunidade_locais l on l.chave = r.local order by r.inicio desc limit 100`),
  operadoras: () => consulta("select id, nome, aprovada, criada_em from operadoras order by aprovada, nome"),
  configuracoes: async () => ({ radar: await limiarRadar(), padrao: TITULOS, titulos: (await uma("select valor from configuracoes where chave = 'titulos'"))?.valor ?? {} }),
  auditoria: () => consulta("select admin, acao, detalhe, em from auditoria order by id desc limit 200"),
};

/* --------------------------------- Alterações ----------------------------- */

const texto = (v, max = 100) => (typeof v === "string" && v.length > 0 && v.length <= max ? v : null);
const gravar = (q, chave, valor) => q("insert into configuracoes (chave, valor) values ($1, $2) on conflict (chave) do update set valor = $2", [chave, JSON.stringify(valor)]);

/** Cada ação devolve o detalhe para o registro, ou nulo se o pedido não vale. */
const ACOES = {
  /** Reenvia um aviso que falhou. O reenvio ainda passa pela conferência de validade da fila. */
  async reprocessar(q, { id }) {
    if (!Number.isSafeInteger(id)) return null;
    const [a] = await q("update avisos set status = 'pendente', tentativas = 0, erro = null, proxima_em = now() where id = $1 and status = 'falhou' returning id", [id]);
    return a && { aviso: id };
  },
  async cancelar(q, { id }) {
    if (!Number.isSafeInteger(id)) return null;
    const [a] = await q("update avisos set status = 'cancelado', erro = 'Cancelado no painel' where id = $1 and status in ('pendente', 'falhou') returning id", [id]);
    return a && { aviso: id };
  },
  async ocultar(q, { id }) {
    const [r] = await q("update relatos set oculto = true where id = $1 returning id", [texto(id)]);
    return r && { relato: r.id };
  },
  /** Volta encerrado: já pode existir outro relato aberto no mesmo lugar. */
  async mostrar(q, { id }) {
    const [r] = await q("update relatos set oculto = false, fim = coalesce(fim, now()) where id = $1 returning id", [texto(id)]);
    return r && { relato: r.id };
  },
  /** Impede novos relatos de quem abriu este, e oculta os que ainda estão abertos. */
  async bloquear(q, { id }) {
    const [c] = await q("select dispositivo from relato_confirmacoes where relato_id = $1 order by em limit 1", [texto(id)]);
    if (!c) return null;
    await q("insert into dispositivos_bloqueados (dispositivo) values ($1) on conflict do nothing", [c.dispositivo]);
    const ocultos = await q(`update relatos r set oculto = true where not oculto and fim is null and not exists
      (select 1 from relato_confirmacoes x where x.relato_id = r.id and x.dispositivo <> $1) and exists (select 1 from relato_confirmacoes x where x.relato_id = r.id and x.dispositivo = $1) returning id`, [c.dispositivo]);
    return { relato: id, ocultos: ocultos.length };
  },
  async aprovar_operadora(q, { id, nome }) {
    const novo = texto(nome, 60)?.trim();
    const [o] = novo ? await q("update operadoras set aprovada = true, nome = $2 where id = $1 returning id", [texto(id), novo]) : [];
    return o && { operadora: o.id, nome: novo };
  },
  async recusar_operadora(q, { id }) {
    const [o] = await q("delete from operadoras where id = $1 and not aprovada returning id", [texto(id)]);
    return o && { operadora: o.id };
  },
  async radar(q, { minimo }) {
    if (!Number.isInteger(minimo) || minimo < 2 || minimo > 100) return null;
    await gravar(q, "radar_minimo", minimo);
    return { minimo };
  },
  async titulos(q, { titulos }) {
    const limpos = Object.fromEntries(Object.entries(titulos ?? {}).filter(([k, v]) => Object.hasOwn(TITULOS, k) && texto(v, 80)?.trim()).map(([k, v]) => [k, v.trim()]));
    await gravar(q, "titulos", limpos);
    return { titulos: limpos };
  },
};
/** Vai para os contatos do admin, guardados no banco, ou para as notificações do próprio navegador. */
async function testar(canal, eu, dono) {
  const titulo = "Teste de aviso";
  const texto = "TESTE: mensagem pedida na administração para conferir o canal. Não há nenhuma interrupção sendo informada aqui.";
  const contatos = (await uma("select valor from configuracoes where chave = 'contatos_teste'"))?.valor ?? {};
  try {
    if (canal === "E-mail" && contatos.email) {
      await enviarEmail(contatos.email, `caiuai — ${titulo}`, texto, modeloEmail({ titulo, linhas: [texto], botao: "Abrir CaiuAI", link: publicUrl() }), async () => true);
    } else if (canal === "WhatsApp" && contatos.whatsapp) {
      await enviarWhatsapp(contatos.whatsapp, texto);
    } else if (canal === "Desktop") {
      const aparelhos = await consulta(`select distinct p.* from push_assinaturas p join inscricoes i on i.canal = 'push' and i.destino = p.endpoint where i.controles && $1::text[]`, [dono()]);
      const enviados = await Promise.all(aparelhos.map(p => enviarPush(p, { titulo, corpo: texto, url: publicUrl() })));
      if (!enviados.includes(true)) return { status: 409, erro: "Ligue o Desktop em um dos seus locais neste navegador antes de testar." };
    } else {
      return { status: 409, erro: "Não há contato de teste cadastrado para este canal." };
    }
  } catch (erro) {
    registrar("erro", "teste_do_admin", { canal, erro: erro.message });
    return { status: 502, erro: `Não foi possível enviar por ${canal}.` };
  }
  await auditar(eu.nome, "testar", { canal });
  return { status: 200, corpo: { ok: true } };
}

const DO_MODERADOR = ["relatos", "operadoras", "ocultar", "mostrar", "bloquear", "aprovar_operadora", "recusar_operadora"];

export async function atender({ metodo, rota, q: busca, dados, dono, req, res }) {
  const nome = rota.slice("/api/admin/".length);
  if (metodo === "POST" && nome === "entrar") return entrar(dados, res);
  const eu = await quem(req);
  if (!eu) return { status: 401, erro: "Entre para continuar." };
  if (nome === "eu" && metodo === "GET") return { status: 200, corpo: { nome: eu.nome, papel: eu.papel } };
  if (nome === "sair" && metodo === "POST") {
    await consulta("delete from admin_sessoes where hash = $1", [eu.hash]);
    gravarCookie(res, COOKIE, "", 0, "Strict");
    return { status: 200, corpo: { ok: true } };
  }
  if (nome === "testar" && metodo === "POST" && eu.papel === "admin") return testar(dados.canal, eu, dono);
  const tabela = metodo === "GET" ? LEITURAS : ACOES;
  if (!Object.hasOwn(tabela, nome)) return { status: 404, erro: "Rota não encontrada." };
  if (eu.papel !== "admin" && !DO_MODERADOR.includes(nome)) return { status: 403, erro: "Seu acesso não permite esta ação." };
  if (metodo === "GET") return { status: 200, corpo: { dados: await LEITURAS[nome](busca) } };
  const feito = await transacao(async q => {
    const detalhe = await ACOES[nome](q, dados);
    if (detalhe) await auditar(eu.nome, nome, detalhe, q);
    return detalhe;
  });
  if (!feito) return { status: 400, erro: "Não foi possível aplicar: o item mudou ou o valor é inválido." };
  if (nome === "reprocessar") processarFila().catch(() => {});
  return { status: 200, corpo: { ok: true } };
}
