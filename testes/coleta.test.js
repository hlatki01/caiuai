import test from "node:test";
import assert from "node:assert/strict";
import { agua, energia, quadrado, subir } from "./apoio.js";

const HORA = 3600000;
const DIA = 24 * HORA;

test("coleta, histórico e estatísticas", async t => {
  const s = await subir("t_coleta");
  t.after(() => s.fechar());
  const { api, app, consulta, fontes } = s;
  const { resumir, unir, sobreposicao, historico } = await import("../servidor/estatisticas.js");
  const { horaCopelParaIso, horaDeBrasiliaParaIso } = await import("../servidor/fontes.js");
  const CENTRO = { municipio: "Curitiba", pontos: [[-25.4, -49.2]], bairro: "CENTRO" };
  const url = `situacao?municipio=Curitiba&rua=Centro&bairro=Centro&pts=-25.4,-49.2`;

  await t.test("horários das fontes", () => {
    assert.equal(horaCopelParaIso("2026-12-26 08:00:00"), "2026-12-26T14:00:00.000Z");
    assert.equal(horaDeBrasiliaParaIso("26/12/2026 08:00"), "2026-12-26T11:00:00.000Z");
    assert.equal(horaDeBrasiliaParaIso(""), null);
    assert.equal(horaCopelParaIso("amanhã"), null);
  });

  await t.test("sem nenhuma leitura, a energia aparece como não verificada", async () => {
    fontes.copel = "fora";
    await app.cicloEnergia();
    fontes.sanepar = "fora";
    const { corpo } = await api(url);
    assert.equal(corpo.energia.ok, false);
    assert.equal(corpo.agua.ok, false);
  });

  await t.test("soma os pontos da mesma ocorrência e registra a linha do tempo", async () => {
    fontes.sanepar = [];
    fontes.copel = [energia(), energia({ latitude: -25.401, qtd_consumidores: 5 }), energia({ municipio: "CIDADE INEXISTENTE" })];
    await app.cicloEnergia();
    let { corpo } = await api(url);
    assert.equal(corpo.energia.interrupcoes.length, 1);
    assert.equal(corpo.energia.interrupcoes[0].consumidores, 15);
    assert.equal(corpo.energia.interrupcoes[0].afeta, true);
    const { id } = corpo.energia.interrupcoes[0];
    fontes.copel = [energia({ previsao_restabelecimento: "2026-12-26 15:00:00", status_equipe: "No local", qtd_consumidores: 80 })];
    await app.cicloEnergia();
    fontes.copel = [];
    await app.cicloEnergia();
    assert.equal((await api("ocorrencia?id=" + id)).corpo.fim, null, "uma ausência não encerra");
    assert.equal((await api(url)).corpo.energia.interrupcoes.length, 0, "a tela mostra só o que está na lista");
    await app.cicloEnergia();
    ({ corpo } = await api("ocorrencia?id=" + id));
    assert.deepEqual(corpo.eventos.map(e => e.tipo), ["registrada", "previsao", "equipe", "consumidores", "encerrada"]);
    assert.equal(corpo.consumidores_max, 80);
    assert.equal(corpo.fim_impreciso, false);
    assert.equal((await api("ocorrencia?id=abc")).status, 404);
  });

  await t.test("ocorrência que some e volta é a mesma, e só encerra depois do prazo", async t => {
    process.env.PRAZO_AUSENCIA_MS = "900000";
    t.after(() => { process.env.PRAZO_AUSENCIA_MS = "0"; });
    const linhas = () => consulta("select id, fim, ausente_desde from ocorrencias where codigo = 'vai-e-volta'");
    const ler = async lista => { fontes.copel = lista; await app.cicloEnergia(); };
    const o = energia({ id_ocorrencia: "vai-e-volta" });
    await ler([o]);
    for (let i = 0; i < 3; i++) await ler([]);
    assert.equal((await linhas())[0].fim, null, "três leituras em menos de 15 minutos não encerram");
    await ler([o]);
    assert.equal((await linhas())[0].ausente_desde, null);
    await ler([]);
    await consulta("update ocorrencias set ausente_desde = ausente_desde - interval '16 minutes', vista_ultima = vista_ultima - interval '16 minutes' where codigo = 'vai-e-volta'");
    await ler([]);
    const [encerrada] = await linhas();
    assert.ok(encerrada.fim, "encerra depois do prazo");
    assert.ok(Date.now() - encerrada.fim > 15 * 60000, "o fim é o momento em que sumiu");
    await ler([o]);
    const depois = await linhas();
    assert.equal(depois.length, 1, "voltou em menos de 2 horas: não é outra");
    assert.equal(depois[0].fim, null);
    fontes.copel = [];
  });

  await t.test("atinge por bairro ou por distância, só na mesma cidade", async () => {
    const { atinge } = await import("../servidor/coleta.js");
    const o = { municipio: "Curitiba", bairro: "CENTRO", pontos: [[-25.4, -49.2]] };
    assert.ok(atinge(o, "Curitiba", [[-25.9, -49.9]], "Centro"));
    assert.ok(atinge(o, "Curitiba", [[-25.404, -49.2]], "Batel"));
    assert.ok(!atinge(o, "Curitiba", [[-25.41, -49.2]], "Batel"));
    assert.ok(!atinge(o, "Irati", [[-25.4, -49.2]], "Centro"));
  });

  await t.test("lacuna de leitura abre outro período e marca o fim como impreciso", async () => {
    fontes.copel = [energia({ id_ocorrencia: 7 })];
    await app.cicloEnergia();
    const antes = (await consulta("select count(*) as n from cobertura where fonte = 'copel'"))[0].n;
    await consulta("update cobertura set inicio = inicio - interval '3 hours', fim = fim - interval '2 hours'");
    await consulta("update ocorrencias set vista_ultima = vista_ultima - interval '2 hours' where fim is null");
    fontes.copel = [];
    await app.cicloEnergia();
    await app.cicloEnergia();
    assert.equal((await consulta("select count(*) as n from cobertura where fonte = 'copel'"))[0].n, antes + 1);
    assert.equal((await consulta("select fim_impreciso from ocorrencias where codigo = '7'"))[0].fim_impreciso, true);
  });

  await t.test("contas de período", () => {
    assert.deepEqual(unir([[5, 8], [1, 3], [2, 6]]), [[1, 8]]);
    assert.deepEqual(unir([[0, 100]], 10, 20), [[10, 20]]);
    assert.equal(sobreposicao([[0, 10]], [[5, 7], [9, 20]]), 3);
    const base = Date.parse("2026-12-01T00:00:00Z");
    const o = (a, b, extra) => ({ inicio: new Date(base + a * HORA), fim: b === null ? null : new Date(base + b * HORA), vista_ultima: new Date(base + 48 * HORA), ...extra });
    // Duas faltas sobrepostas não contam o tempo duas vezes, e o que não foi monitorado não entra.
    const r = resumir([o(0, 4), o(2, 6), o(40, 44, { fim_impreciso: true })], [[base, base + 30 * HORA]], base, base + 48 * HORA);
    assert.equal(r.semServicoMs, 6 * HORA);
    assert.equal(r.mediaMs, 4 * HORA);
    assert.equal(r.disponibilidade, 1 - 6 / 30);
    assert.equal(resumir([], [[base, base + 5 * HORA]], base, base + DIA).disponibilidade, null);
  });

  await t.test("histórico de 30 dias com comparação só quando há cobertura", async () => {
    await consulta("truncate ocorrencias, cobertura cascade");
    const agora = Date.now();
    const nova = (dias, horas) => consulta(`insert into ocorrencias (servico, codigo, municipio, bairro, inicio, fim, vista_em, vista_ultima)
      values ('energia', $1, 'Curitiba', 'CENTRO', $2, $3, $2, $3)`, [`h${dias}`, new Date(agora - dias * DIA), new Date(agora - dias * DIA + horas * HORA)]);
    await nova(3, 2); await nova(10, 4); await nova(40, 1);
    await consulta("insert into cobertura values ('copel', 'PR', $1, $2)", [new Date(agora - 20 * DIA), new Date(agora)]);
    let h = await historico("energia", CENTRO, agora - 30 * DIA, agora);
    assert.equal(h.quantidade, 2);
    assert.equal(h.mediaMs, 3 * HORA);
    assert.equal(h.semServicoMs, 6 * HORA);
    assert.equal(h.anterior, null);
    assert.ok(Math.abs(h.monitoradoMs - 20 * DIA) < 1000);
    assert.equal(h.porHora.reduce((a, b) => a + b), 2);
    await consulta("update cobertura set inicio = $1", [new Date(agora - 70 * DIA)]);
    h = await historico("energia", CENTRO, agora - 30 * DIA, agora);
    assert.equal(h.anterior.quantidade, 1);
    const pela = async p => (await api(`historico?municipio=Curitiba&rua=x&bairro=Centro&pts=-25.4,-49.2&${p}`));
    assert.equal((await pela("periodo=7d")).corpo.quantidade, 1);
    assert.equal((await pela("periodo=90d")).corpo.quantidade, 3);
    assert.equal((await pela("periodo=12m")).corpo.serie.length, 13);
    const dia = d => new Date(agora - d * DIA - 3 * HORA).toISOString().slice(0, 10);
    assert.equal((await pela(`de=${dia(11)}&ate=${dia(9)}`)).corpo.quantidade, 1);
    assert.equal((await pela("periodo=2d")).status, 400);
    assert.equal((await pela("de=2026-13-01&ate=x")).status, 400);
  });

  await t.test("água é lida por cidade, em rodízio, e o endereço é conferido pela área", async () => {
    const { esquecerAgua, cidadesComAgua } = await import("../servidor/coleta.js");
    const ler = async () => { esquecerAgua(); await app.cicloAgua(); };
    const abertas = () => consulta("select municipio, bairro, ausente_desde from ocorrencias where servico = 'agua' and fim is null order by municipio");
    const naRua = async (lat, lon) => { const a = (await api(`situacao?municipio=Curitiba&rua=X&pts=${lat},${lon}`)).corpo.agua; assert.equal(a.paradas[0]?.area, undefined); return a.paradas.length; };
    fontes.sanepar = Array.from({ length: 45 }, (_, i) => agua({ man_motivo: `MOTIVO ${i}`, man_situacao: 4 - (i === 44), area: quadrado(-25.4, -49.2) }));
    esquecerAgua();
    assert.equal(await naRua(-25.4, -49.2), 1, "a única parada aberta está na terceira página");
    await consulta("delete from ocorrencias where servico = 'agua'");
    // Duas áreas sobrepostas da mesma parada: quem está nas duas continua atingido.
    fontes.sanepar = [agua({ area: quadrado(-25.4, -49.2) }), agua({ man_protocolo: 2, area: quadrado(-25.4, -49.2, 0.002) })];
    esquecerAgua();
    assert.deepEqual([await naRua(-25.4, -49.2), await naRua(-25.41, -49.2)], [1, 0]);
    assert.equal((await abertas()).length, 1, "a consulta de uma cidade já alimenta o histórico, sem aviso ativo");
    assert.equal((await api("historico?servico=agua&municipio=Curitiba&rua=X&pts=-25.4,-49.2")).corpo.quantidade, 1);
    assert.equal((await api("historico?servico=agua&municipio=Curitiba&rua=X&pts=-25.41,-49.2")).corpo.quantidade, 0);
    for (let i = 0; i < 3; i++) await ler();
    assert.equal(cidadesComAgua(), 344, "três ciclos leem todas as cidades da Sanepar");
    assert.equal((await abertas()).length, 1, "a parada não se repete nas cidades vizinhas");
    fontes.sanepar = "fora";
    await ler(); await ler();
    assert.equal((await abertas())[0].ausente_desde, null, "fonte fora do ar não é ausência");
    fontes.sanepar = [];
    esquecerAgua();
    await app.cicloAgua(); await app.cicloAgua();
    assert.equal((await abertas()).length, 1, "a mesma resposta não conta como duas ausências");
    await ler();
    assert.equal((await abertas()).length, 0);
  });

  await t.test("se a Sanepar recusa, o rodízio para e só o que é urgente segue", async t => {
    const { coletarAgua, esquecerAgua } = await import("../servidor/coleta.js");
    esquecerAgua();
    const simulado = globalThis.fetch;
    t.after(() => { globalThis.fetch = simulado; esquecerAgua(); });
    let pedidos = 0;
    globalThis.fetch = async () => { pedidos++; return new Response("", { status: 403 }); };
    assert.equal((await coletarAgua()).size, 0);
    assert.ok(pedidos <= 3, `${pedidos} pedidos`);
    pedidos = 0;
    await coletarAgua();
    assert.equal(pedidos, 0);
  });

  await t.test("a Cocel entra em Campo Largo, por bairro, e não se mistura com a Copel", async () => {
    const o = (extra = {}) => ({ NumeroOcorrencia: "1/26", Municipio: "Campo Largo", Bairro: "Centro", DataSolicitacao: "26/12/2026 08:57:00", Tipo: "Não Programada", Status: "Andamento", Consumidores: 12, ...extra });
    const em = async q => (await api(`situacao?municipio=Campo Largo&${q}`)).corpo.energia;
    fontes.copel = [energia({ id_ocorrencia: 50 })];
    fontes.cocel = [o(), o({ NumeroOcorrencia: "2/26", Consumidores: 0 })];
    await app.cicloEnergia();
    const bairro = await em("rua=Centro&bairro=CENTRO&pts=-25.459,-49.529");
    assert.equal(bairro.empresa.nome, "Cocel");
    assert.deepEqual(bairro.interrupcoes.map(i => [i.empresa, i.consumidores, i.afeta]), [["Cocel", 12, true]], "sem consumidor atingido não é falta");
    const rua = await em("rua=X&pts=-25.459,-49.529");
    assert.deepEqual([rua.interrupcoes[0].afeta, rua.bairroAproximado], [false, null], "sem o bairro informado, não adivinha");
    // Uma empresa fora do ar não encerra o que é dela, e a outra segue.
    fontes.cocel = "fora"; fontes.copel = [];
    await app.cicloEnergia(); await app.cicloEnergia();
    assert.deepEqual((await consulta("select codigo from ocorrencias where servico = 'energia' and fim is null")).map(x => x.codigo), ["cocel-1/26"]);
    fontes.cocel = [];
    await app.cicloEnergia(); await app.cicloEnergia();
    assert.equal((await em("rua=X&pts=-25.459,-49.529")).interrupcoes.length, 0);
    const h = (await api("historico?municipio=Campo Largo&rua=Centro&bairro=CENTRO&pts=-25.459,-49.529")).corpo;
    assert.ok(h.quantidade === 1 && h.monitoradoDesde);
  });

  await t.test("onde a principal é outra empresa sem dados, nada vira 'normal'", async () => {
    const { corpo } = await api("situacao?municipio=Guarapuava&rua=X&pts=-25.39,-51.46");
    assert.deepEqual([corpo.energia.empresa.nome, corpo.energia.empresa.lida], ["Energisa Sul-Sudeste", false]);
    assert.equal((await api("historico?municipio=Guarapuava&rua=X&pts=-25.39,-51.46")).corpo.monitoradoDesde, null);
    assert.equal((await api("situacao?municipio=Irati&rua=X&pts=-25.4672,-50.6511")).corpo.energia.empresa, null);
  });

  await t.test("as listas de outras empresas só têm cidades que existem, sem repetição", async () => {
    const { DISTRIBUIDORAS, ressalvaDaEnergia, SEM_SANEPAR } = await import("../servidor/distribuidoras.js");
    const { MUNICIPIOS } = await import("../servidor/enderecos.js");
    const nomes = new Set(MUNICIPIOS.map(m => m.nome));
    assert.deepEqual([...SEM_SANEPAR, ...Object.keys(DISTRIBUIDORAS)].filter(n => !nomes.has(n)), []);
    assert.equal(new Set(SEM_SANEPAR).size, 55);
    // Um nome escrito errado na lista não acharia a cidade e o total cairia.
    const parciais = [...nomes].filter(ressalvaDaEnergia);
    assert.equal(parciais.length, 37);
    assert.deepEqual(parciais.filter(n => DISTRIBUIDORAS[n]), []);
  });

  await t.test("cidade com outra empresa em parte ou com outro serviço de água avisa que faltam dados", async () => {
    const { esquecerAgua } = await import("../servidor/coleta.js");
    fontes.sanepar = [];
    const rondon = (await api("situacao?municipio=Marechal Cândido Rondon&rua=X&pts=-24.5561,-54.0567")).corpo;
    assert.match(rondon.energia.ressalva, /parte de Marechal Cândido Rondon recebe energia de cooperativa rural/);
    assert.match(rondon.agua.ressalva, /não é da Sanepar/);
    assert.equal((await api("historico?servico=agua&municipio=Marechal Cândido Rondon&rua=X&pts=-24.5561,-54.0567")).corpo.monitoradoDesde, null);
    // Parada de Pontal do Paraná cuja área passa do limite: não é falta de água em Paranaguá.
    fontes.sanepar = [agua({ area: quadrado(-25.571, -48.3641) })];
    await consulta(`insert into ocorrencias (servico, codigo, municipio, bairro, inicio, vista_em, vista_ultima, area)
      values ('agua', 'antiga', 'Paranaguá', 'ILHA DO MEL', now(), now(), now(), '[]')`);
    for (let i = 0; i < 2; i++) {
      esquecerAgua();
      assert.deepEqual((await api("situacao?municipio=Paranaguá&rua=Ilha do Mel&bairro=ILHA DO MEL&pts=-25.571,-48.3641")).corpo.agua.paradas, []);
    }
    assert.equal((await consulta("select 1 from ocorrencias where municipio = 'Paranaguá' and fim is null")).length, 0, "a que já estava aberta encerra");
    const irati = (await api("situacao?municipio=Irati&rua=X&pts=-25.4672,-50.6511")).corpo;
    assert.deepEqual([irati.energia.ressalva, irati.agua.ressalva], [null, null]);
  });
});
