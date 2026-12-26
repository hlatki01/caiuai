import test from "node:test";
import assert from "node:assert/strict";
import { subir } from "./apoio.js";

test("administração", async t => {
  const s = await subir("t_admin");
  t.after(() => s.fechar());
  const { api, consulta, envios } = s;
  const { criarAdmin } = await import("../servidor/admin.js");

  const chefe = await criarAdmin("ana", "admin");
  const moderador = await criarAdmin("beto", "moderador");
  const entrar = async c => {
    const r = await s.http(`${s.base}/api/admin/entrar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome: c.nome, senha: c.senha }) });
    return { status: r.status, cookie: r.headers.getSetCookie()[0]?.split(";")[0] ?? "", completo: r.headers.getSetCookie()[0] ?? "" };
  };
  let ana, beto;

  await t.test("exige a senha certa, e trocar a senha encerra a anterior e a sessão", async () => {
    assert.equal((await entrar({ ...chefe, senha: "errada" })).status, 401);
    assert.equal((await entrar({ ...chefe, nome: "ninguem" })).status, 401);
    const antiga = await criarAdmin("ana", "admin");
    const sessao = (await entrar(antiga)).cookie;
    assert.equal((await api("admin/eu", undefined, sessao)).status, 200);
    Object.assign(chefe, await criarAdmin("ana", "admin"));
    assert.equal((await api("admin/eu", undefined, sessao)).status, 401);
    assert.equal((await entrar(antiga)).status, 401);
    const r = await entrar(chefe);
    assert.equal(r.status, 200);
    assert.match(r.completo, /HttpOnly; SameSite=Strict; Secure/);
    ana = r.cookie;
    beto = (await entrar(moderador)).cookie;
    const guardado = JSON.stringify(await consulta("select * from admins")) + JSON.stringify(await consulta("select * from admin_sessoes"));
    assert.ok(!guardado.includes(chefe.senha) && !guardado.includes(ana.split("=")[1]));
  });

  await t.test("sem sessão nada responde, e o moderador só modera", async () => {
    for (const r of ["resumo", "avisos", "relatos", "operadoras", "configuracoes", "auditoria", "eu"]) assert.equal((await api(`admin/${r}`)).status, 401, r);
    assert.equal((await api("admin/radar", { minimo: 5 })).status, 401);
    assert.equal((await api("admin/relatos", undefined, beto)).status, 200);
    assert.equal((await api("admin/avisos", undefined, beto)).status, 403);
    assert.equal((await api("admin/radar", { minimo: 5 }, beto)).status, 403);
    assert.equal((await api("admin/toString", undefined, ana)).status, 404);
  });

  await t.test("modera relatos, bloqueia o aparelho e registra quem fez", async () => {
    const relato = { municipio: "Irati", nome: "Centro", tipoLocal: "bairro", servico: "energia", acao: "sem", dispositivo: "ruim" };
    const { corpo } = await api("comunidade/relato", relato);
    assert.equal((await api("admin/bloquear", { id: corpo.relato.id }, beto)).status, 200);
    const c = await api("comunidade?municipio=Irati&nome=Centro&tipoLocal=bairro&dispositivo=x");
    assert.equal(c.corpo.abertos.length, 0);
    assert.equal((await api("comunidade/relato", relato)).status, 403);
    assert.equal((await api("admin/mostrar", { id: corpo.relato.id }, beto)).status, 200);
    const { corpo: a } = await api("admin/auditoria", undefined, ana);
    assert.deepEqual(a.dados.slice(0, 2).map(x => [x.admin, x.acao]), [["beto", "mostrar"], ["beto", "bloquear"]]);
  });

  await t.test("operadora sugerida só aparece depois de aprovada", async () => {
    await api("operadoras", { nome: "Fibra Boa" });
    const nomes = async () => (await api("operadoras")).corpo.operadoras.map(o => o.nome);
    assert.ok(!(await nomes()).includes("Fibra Boa"));
    await api("admin/aprovar_operadora", { id: "fibra-boa", nome: "Fibra Boa" }, beto);
    assert.ok((await nomes()).includes("Fibra Boa"));
  });

  await t.test("reenvia aviso que falhou, com o destino mascarado e o título do painel", async () => {
    const { cookie } = await api("avisos/lidas", {});
    await api("inscricoes", { municipio: "Irati", rua: "Rua A", pontos: [[-25.4672, -50.6511]], email: "pessoa@example.org", aceite: true }, cookie);
    await s.http(s.base + envios.at(-1).texto.match(/https:\/\/teste\.invalid(\S+)/)[1], { method: "POST", headers: { cookie } });
    const [i] = await consulta("select id from inscricoes");
    const [a] = await consulta("insert into avisos (inscricao_id, chave, tipo, titulo, linhas, status) values ($1, 'x', 'teste', 'T', '[\"TESTE\"]', 'falhou') returning id", [i.id]);
    const { corpo } = await api("admin/avisos", undefined, ana);
    assert.equal(corpo.dados[0].destino, "p•••@example.org");
    const antes = envios.length;
    assert.equal((await api("admin/reprocessar", { id: a.id }, ana)).status, 200);
    await s.app.cicloEnergia();
    assert.equal(envios.length, antes + 1);
    assert.equal((await api("admin/reprocessar", { id: a.id }, ana)).status, 400);
    await api("admin/titulos", { titulos: { falta_energia: "Caiu a luz", invalido: "x" } }, ana);
    assert.deepEqual((await api("admin/configuracoes", undefined, ana)).corpo.dados.titulos, { falta_energia: "Caiu a luz" });
    assert.equal((await api("admin/resumo", undefined, ana)).status, 200);
  });

  await t.test("teste de canal: só o admin, e só para os contatos dele", async () => {
    envios.length = 0;
    const testar = (canal, c) => api("admin/testar", { canal, email: "outra@example.org" }, c);
    assert.equal((await testar("E-mail")).status, 401);
    assert.notEqual((await testar("E-mail", beto)).status, 200, "moderador não testa");
    assert.equal((await testar("E-mail", ana)).status, 409, "sem contato cadastrado");
    await consulta("insert into configuracoes (chave, valor) values ('contatos_teste', $1)", [JSON.stringify({ email: "admin@example.org", whatsapp: "5542900000000" })]);
    for (const canal of ["E-mail", "WhatsApp"]) assert.equal((await testar(canal, ana)).status, 200, canal);
    assert.equal((await testar("Desktop", ana)).status, 409, "navegador sem notificação ligada");
    assert.equal((await testar("Outro", ana)).status, 409);
    assert.deepEqual(envios.map(e => [e.canal, e.para]), [["email", "admin@example.org"], ["whatsapp", "5542900000000"]]);
    assert.ok(envios.every(e => e.texto.startsWith("TESTE")));
    const registro = await consulta("select detalhe from auditoria where acao = 'testar'");
    assert.equal(registro.length, 2);
    assert.doesNotMatch(JSON.stringify(registro) + JSON.stringify((await api("admin/configuracoes", undefined, ana)).corpo), /example|5542/);
  });

  await t.test("recriar a credencial encerra as sessões", async () => {
    await criarAdmin("ana", "admin");
    assert.equal((await api("admin/eu", undefined, ana)).status, 401);
    await api("admin/sair", {}, beto);
    assert.equal((await api("admin/eu", undefined, beto)).status, 401);
  });
});
