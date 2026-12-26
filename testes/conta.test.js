import test from "node:test";
import assert from "node:assert/strict";
import { agua, energia, quadrado, subir } from "./apoio.js";

test("conta, painel e dados pessoais", async t => {
  const s = await subir("t_conta");
  t.after(() => s.fechar());
  const { api, app, consulta, envios, fontes } = s;
  const LOCAL = { municipio: "Irati", rua: "Rua A", pontos: [[-25.4672, -50.6511]] };
  const post = (rota, cookie = "") => s.http(s.base + rota, { method: "POST", headers: { cookie }, redirect: "manual" });
  const cookies = r => r.headers.getSetCookie().map(c => c.split(";")[0]);
  const linkDe = e => e.texto.match(/https:\/\/teste\.invalid(\S+)/)[1];

  async function novoNavegador() { return (await api("avisos/lidas", {})).cookie; }
  async function inscrever(cookie, email, quemConfirma = cookie) {
    envios.length = 0;
    await api("inscricoes", { ...LOCAL, email, aceite: true }, cookie);
    await post(linkDe(envios.at(-1)), quemConfirma);
  }
  async function entrar(cookie, email) {
    envios.length = 0;
    assert.equal((await api("conta/entrar", { email, aceite: true }, cookie)).status, 202);
    const link = linkDe(envios.at(-1));
    assert.equal((await s.http(s.base + link)).status, 200, "abrir o link não consome");
    const r = await post(link, cookie);
    assert.equal(r.status, 303);
    assert.equal((await post(link, cookie)).status, 404);
    return `${cookie}; ${cookies(r).find(c => c.startsWith("__Host-caiuai-conta"))}`;
  }
  const pc = await novoNavegador();
  const celular = await novoNavegador();
  let pcConta, celularConta;

  await t.test("a conta leva os avisos confirmados para outro aparelho", async () => {
    await inscrever(pc, "eu@example.org");
    pcConta = await entrar(pc, "eu@example.org");
    celularConta = await entrar(celular, "eu@example.org");
    const { canais } = (await api("inscricoes/meus", undefined, celularConta)).corpo;
    assert.equal(canais.length, 1);
    assert.equal(canais[0].copiavel, true);
    assert.equal((await api("inscricoes/meus", undefined, celular)).corpo.canais.length, 0);
    const r = await api("inscricoes/meus", { municipio: "Irati", nome: "Rua A", tipoLocal: "rua", acao: "pausar" }, celularConta);
    assert.equal(r.corpo.vinculados, 1);
  });

  await t.test("digitar o e-mail de outra pessoa não leva o canal dela para a minha conta", async () => {
    const mau = await novoNavegador();
    const vitima = await novoNavegador();
    await inscrever(mau, "vitima@example.org", vitima);
    const mauConta = await entrar(mau, "mau@example.org");
    const { canais } = (await api("inscricoes/meus", undefined, mauConta)).corpo;
    assert.equal(canais.some(c => c.copiavel), false);
    assert.doesNotMatch(JSON.stringify((await api("meus-dados/exportar", { dispositivo: "x" }, mauConta)).corpo), /vitima/);
  });

  await t.test("pedir o link de novo em seguida é recusado, e e-mail inválido também", async () => {
    assert.equal((await api("conta/entrar", { email: "eu@example.org" })).status, 400, "sem aceite");
    assert.equal((await api("conta/entrar", { email: "eu@example.org", aceite: true })).status, 202);
    assert.equal((await api("conta/entrar", { email: "eu@example.org", aceite: true })).status, 429);
    assert.equal((await api("conta/entrar", { email: "x" })).status, 400);
    assert.ok((await consulta("select hash from conta_sessoes")).every(l => !pcConta.includes(l.hash)));
  });

  await t.test("locais sincronizam e conflito devolve a versão atual", async () => {
    const casa = { id: "irati|rua a", municipio: "Irati", rua: "Rua A", apelido: "Casa", icone: "casa", favorito: true, extra: "descartado" };
    assert.equal((await api("conta/locais", { locais: [casa], revisao: 0 }, pc)).status, 401);
    const r = await api("conta/locais", { locais: [casa], revisao: 0 }, pcConta);
    assert.equal(r.corpo.revisao, 1);
    assert.equal(r.corpo.locais[0].extra, undefined);
    assert.equal((await api("conta", undefined, celularConta)).corpo.conta.locais[0].apelido, "Casa");
    const c = await api("conta/locais", { locais: [], revisao: 0 }, celularConta);
    assert.equal(c.corpo.conflito, true);
    assert.equal(c.corpo.locais.length, 1);
    assert.equal((await api("conta/locais", { locais: [{ id: 1 }], revisao: 1 }, pcConta)).status, 400);
  });

  await t.test("painel e mapa do estado mostram a cobertura real e escondem o endereço", async () => {
    const antes = (await api("painel")).corpo;
    assert.equal(antes.energia.ok, false);
    await new Promise(r => setTimeout(r, 0));
    fontes.copel = [energia(), energia({ id_ocorrencia: 2, municipio: "IRATI", bairro: "CENTRO", qtd_consumidores: 7 })];
    fontes.sanepar = [agua({ area: quadrado(-25.469, -50.653, 0.006) })];
    await consulta("update inscricoes set ativo = true");
    await app.cicloEnergia();
    await app.cicloAgua();
    const { painel, mapaDoEstado } = await import("../servidor/painel.js");
    t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 60_000 });
    const p = await painel();
    const m = await mapaDoEstado();
    t.mock.timers.reset();
    assert.deepEqual([p.energia.interrupcoes, p.energia.consumidores, p.energia.municipios], [2, 17, 2]);
    assert.deepEqual([p.agua.interrupcoes, p.agua.cidades, p.agua.total], [1, 134, 399]);
    assert.equal(m.energia.itens.length, 2);
    assert.equal(m.agua.itens[0].bairro.length > 0, true);
    assert.doesNotMatch(JSON.stringify(m.agua), /-25\.4672|Rua A/);
  });

  await t.test("exporta e apaga os dados da pessoa, em todos os aparelhos", async () => {
    await api("comunidade/relato", { municipio: "Irati", nome: "Centro", tipoLocal: "bairro", servico: "energia", acao: "sem", dispositivo: "meu-pc" });
    const { corpo } = await api("meus-dados/exportar", { dispositivo: "meu-pc" }, pcConta);
    assert.equal(corpo.conta.email, "eu@example.org");
    assert.equal(corpo.inscricoes[0].destino, "eu@example.org");
    assert.equal(corpo.relatos.length, 1);
    assert.equal((await api("meus-dados/excluir", { dispositivo: "meu-pc" }, pcConta)).status, 200);
    assert.equal((await consulta("select 1 from contas where email = 'eu@example.org'")).length, 0);
    assert.equal((await consulta("select 1 from inscricoes where destino = 'eu@example.org'")).length, 0);
    assert.equal((await consulta("select 1 from relato_confirmacoes where dispositivo = 'meu-pc'")).length, 0);
    assert.equal((await consulta("select 1 from relatos")).length, 1);
    assert.equal((await api("conta", undefined, celularConta)).corpo.conta, null);
  });
});
