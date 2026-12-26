import test from "node:test";
import assert from "node:assert/strict";
import { subir } from "./apoio.js";

const RUA = "Rua Jany Nunes Stoklos";
const chave = "r|IRATI|RUAJANYNUNESSTOKLOS";
const agora = new Date().toISOString();
const ANTIGOS = {
  "inscricoes.json": [
    { id: "11111111-1111-4111-8111-111111111111", email: "a@example.org", chaveRua: "IRATI|rua|X", tipoLocal: "rua", municipio: "Irati", rua: "X",
      pontos: [[-25.4, -50.6]], bairro: null, controles: ["dono"], ativo: true, confirmado: true, token: "a".repeat(64), solicitadoEm: Date.now(), assinatura: "", revisao: 2 },
    { id: "22222222-2222-4222-8222-222222222222", whatsapp: "5541999999999", chaveRua: "IRATI|rua|X", tipoLocal: "rua", municipio: "Irati", rua: "X",
      pontos: [[-25.4, -50.6]], bairro: null, controles: ["dono"], ativo: false, solicitadoEm: Date.now(), expira: Date.now() - 1, codigo: "b".repeat(64) },
  ],
  "comunidade.json": {
    locais: { [chave]: { nome: RUA, bairro: "VILLAGE SOLARIS", bairroPostal: "NHAPINDAZAL", ponto: [-25.48, -50.636] } },
    relatos: [{ id: "a", servico: "agua", inicio: agora, local: chave, votos: { cima: ["v1", "v2"], baixo: [] } },
      { id: "b", servico: "energia", inicio: agora, fim: agora, local: chave, voltouPor: ["v1"] }],
    sintomas: { [`${chave}|agua`]: { agua_fraca: ["privado1", "privado2"] } },
    atualizacoes: { [`${chave}|agua|agua_fraca`]: Date.now() },
  },
};

test("comunidade", async t => {
  const s = await subir("t_comunidade", ANTIGOS);
  t.after(() => s.fechar());
  const { api, app, consulta, envios, fontes } = s;
  const doBairro = (nome, municipio = "Irati", dispositivo = "eu") => api(`comunidade?tipoLocal=bairro&municipio=${municipio}&nome=${encodeURIComponent(nome)}&dispositivo=${dispositivo}`);
  const relatar = (dispositivo, extra = {}) => api("comunidade/relato", { municipio: "Irati", nome: "Centro", tipoLocal: "bairro", servico: "energia", acao: "sem", dispositivo, ...extra });

  await t.test("importa os arquivos antigos uma vez, sem os pedidos vencidos", async () => {
    const [i, ...resto] = await consulta("select * from inscricoes");
    assert.equal(resto.length, 0);
    assert.deepEqual([i.id, i.token, i.revisao, i.controles, i.destino], ["11111111-1111-4111-8111-111111111111", "a".repeat(64), 2, ["dono"], "a@example.org"]);
    await app.preparar();
    assert.equal((await consulta("select 1 from inscricoes")).length, 1);
    assert.equal((await consulta("select bairro from relatos where id = 'a'"))[0].bairro, "VILLAGE SOLARIS");
  });

  await t.test("o bairro inclui a rua uma vez e o mapa separa histórico e faltas abertas", async () => {
    const bairro = (await doBairro("Village Solaris")).corpo;
    assert.equal(bairro.abertos.length, 1);
    assert.equal(bairro.abertos[0].direto, false);
    assert.equal(bairro.abertos[0].votosCima, 2);
    assert.equal(bairro.historico[0].origem, RUA);
    assert.equal(bairro.sintomas.agua.find(x => x.chave === "agua_fraca").total, 2);
    assert.equal(bairro.grafico.dia.at(-1).agua, 1);
    assert.deepEqual([bairro.grafico.dia.length, bairro.grafico.mes.length, bairro.grafico.ano.length], [14, 12, 5]);
    assert.deepEqual((await doBairro("Nhapindazal")).corpo.historico, bairro.historico);
    const mapa = (await api("mapa?municipio=Irati")).corpo;
    assert.equal(mapa.pontos.length, 1);
    assert.equal(mapa.pontos[0].servicos.find(x => x.aberta).servico, "agua");
    assert.ok(!JSON.stringify(mapa).includes("privado"));
    assert.equal((await api("mapa?municipio=Curitiba")).corpo.pontos.length, 0);
  });

  await t.test("busca por bairro, cidade e ruas homônimas", async () => {
    const buscar = async q => (await api("locais?q=" + encodeURIComponent(q))).corpo.locais;
    const bairros = await buscar("bairro alto da glória");
    assert.ok(bairros.some(l => l.municipio === "Irati") && bairros.some(l => l.municipio === "Curitiba"));
    assert.equal((await buscar("bairro Centro, Irati")).length, 1);
    fontes.ruas = ["Curitiba, Paraná", "Irati, Paraná", "Irati, Santa Catarina"].map((c, i) => ({ text: `Rua A, ${c}, BRA`, magicKey: String(i) }));
    assert.deepEqual((await buscar("Rua A")).filter(l => l.tipo === "rua").map(l => l.municipio), ["Curitiba", "Irati"]);
  });

  await t.test("um relato, várias pessoas, e volta registrada uma vez", async () => {
    assert.equal((await relatar("p1")).status, 201);
    const r = await relatar("p2");
    assert.equal(r.corpo.jaRegistrado, true);
    assert.equal(r.corpo.relato.pessoas, 2);
    assert.equal((await relatar("p2")).corpo.relato.pessoas, 2);
    const { id } = r.corpo.relato;
    assert.equal((await api("comunidade/voto", { relatoId: id, voto: "cima", dispositivo: "p3" })).corpo.votosCima, 1);
    assert.equal((await api("comunidade/voto", { relatoId: id, voto: "baixo", dispositivo: "p3" })).corpo.votosCima, 0);
    assert.equal((await api("comunidade/voto", { relatoId: id, voto: "baixo", dispositivo: "p3" })).corpo.meuVoto, null);
    assert.ok((await relatar("p1", { acao: "voltou" })).corpo.relato.fim);
    assert.equal((await relatar("p4", { acao: "voltou" })).corpo.jaRegistrado, true);
    assert.equal((await doBairro("Centro")).corpo.historico.length, 1);
  });

  await t.test("sintoma liga e desliga, e uma nova falta zera a votação", async () => {
    const votar = d => api("comunidade/sintoma", { municipio: "Irati", nome: "Centro", tipoLocal: "bairro", servico: "energia", sintoma: "caindo", dispositivo: d });
    const total = r => r.corpo.sintomas.find(x => x.chave === "caindo").total;
    assert.equal(total(await votar("p1")), 1);
    assert.equal(total(await votar("p2")), 2);
    assert.equal(total(await votar("p2")), 1);
    await relatar("p1");
    assert.equal((await doBairro("Centro")).corpo.sintomas.energia.find(x => x.chave === "caindo").total, 0);
  });

  await t.test("internet exige operadora conhecida e fica separada por operadora", async () => {
    const internet = (d, extra) => relatar(d, { servico: "internet", problema: "lenta", ...extra });
    assert.equal((await internet("p1")).status, 400);
    assert.equal((await internet("p1", { operadora: "inventada" })).status, 400);
    assert.equal((await internet("p1", { operadora: "vivo" })).corpo.relato.problema, "Internet lenta");
    assert.equal((await internet("p2", { operadora: "claro" })).status, 201);
    assert.equal((await doBairro("Centro")).corpo.abertos.filter(r => r.servico === "internet").length, 2);
    assert.equal((await api("operadoras", { nome: "Provedor <b>" })).status, 400);
    assert.equal((await api("operadoras", { nome: "Fibra do Vale" })).status, 202);
    assert.ok(!(await api("operadoras")).corpo.operadoras.some(o => o.nome === "Fibra do Vale"));
  });

  await t.test("três pessoas abrem o radar e avisam quem acompanha o bairro, uma vez", async () => {
    await consulta("update inscricoes set eventos = '{comunidade}', bairro = 'Centro'");
    await relatar("r1"); // r1 e p1 já somam duas
    assert.equal((await consulta("select 1 from radar where servico = 'energia'")).length, 0);
    await relatar("r2");
    await relatar("r3");
    const abertos = await consulta("select * from radar where servico = 'energia' and fim is null");
    assert.equal(abertos.length, 1);
    await app.cicloEnergia();
    assert.equal(envios.length, 1);
    assert.match(envios[0].texto, /sem confirmação oficial/);
    // Um só endereço de rede não passa de três pessoas, por mais navegadores que use.
    assert.equal(abertos[0].pessoas, 3);
    await consulta("update relato_confirmacoes set em = now() - interval '3 hours'");
    const { atualizarRadar } = await import("../servidor/comunidade.js");
    await atualizarRadar();
    assert.equal((await consulta("select 1 from radar where fim is null")).length, 0);
  });

  await t.test("limita excesso, navegador bloqueado e navegador sem identificação", async () => {
    await consulta("delete from relato_confirmacoes");
    const muitos = async () => { for (let i = 0; i < 11; i++) if ((await relatar("spam", { nome: `Bairro ${i}` })).status === 429) return i; return -1; };
    assert.equal(await muitos(), 10);
    await consulta("insert into dispositivos_bloqueados values ('mau')");
    assert.equal((await relatar("mau")).status, 403);
    assert.equal((await relatar("")).status, 400);
  });

  await t.test("o IP nunca é guardado e o hash some em sete dias", async () => {
    assert.ok(!JSON.stringify(await consulta("select * from relato_confirmacoes")).includes("127.0.0.1"));
    await consulta("update relato_confirmacoes set em = now() - interval '8 days'");
    await app.limpar();
    assert.equal((await consulta("select 1 from relato_confirmacoes where origem is not null")).length, 0);
  });

  await t.test("migrations desfazem e refazem", async () => {
    const { desfazer, migrar } = await import("../servidor/banco.js");
    const total = (await consulta("select 1 from migracoes")).length;
    await desfazer(total);
    assert.deepEqual(await consulta("select tablename from pg_tables where schemaname = 'public'"), [{ tablename: "migracoes" }]);
    await migrar();
    assert.equal((await consulta("select 1 from migracoes")).length, total);
  });
});
