import test from "node:test";
import assert from "node:assert/strict";
import { agua, energia, quadrado, subir } from "./apoio.js";

test("ciclo de vida dos avisos", async t => {
  const s = await subir("t_avisos");
  t.after(() => s.fechar());
  const { api, app, consulta, envios, fontes, falhar } = s;
  const LOCAL = { municipio: "Curitiba", rua: "Rua <teste> & A", pontos: [[-25.4, -49.2]] };
  const NOME = { municipio: "Curitiba", nome: LOCAL.rua, tipoLocal: "rua" };
  const registros = () => consulta("select * from inscricoes order by canal, rua");
  const link = texto => texto.split("https://teste.invalid")[1].split(/\s/)[0];
  const abrir = (rota, metodo = "POST", cabecalhos = {}) => s.http(s.base + rota, { method: metodo, headers: cabecalhos });
  const canais = () => envios.map(e => e.canal).sort();
  /** Duas leituras: a segunda é a que encerra o que sumiu. */
  const normalizar = async () => { fontes.copel = []; await app.cicloEnergia(); await app.cicloEnergia(); };
  const adiantarFila = () => consulta("update avisos set proxima_em = now() where status = 'pendente'");
  let cookie;
  t.beforeEach(() => { envios.length = 0; falhar.clear(); });

  await t.test("o PC não cadastra avisos com links do servidor público", async t => {
    process.env.PUBLIC_URL = "https://caiuai.guilhermeh.me";
    t.after(() => { process.env.PUBLIC_URL = "https://teste.invalid"; });
    assert.equal((await api("inscricoes/config")).corpo.sitePublico, process.env.PUBLIC_URL);
    assert.equal((await api("inscricoes", { ...LOCAL, email: "teste@example.org" })).status, 409);
    assert.equal(envios.length + (await registros()).length, 0);
  });

  await t.test("sem aceite não há inscrição nem mensagem, e consultar não grava cookie", async () => {
    for (const aceite of [undefined, false, "true"]) assert.equal((await api("inscricoes", { ...LOCAL, email: "teste@example.org", aceite })).status, 400);
    assert.equal(envios.length + (await registros()).length, 0);
    for (const rota of ["inscricoes/meus", "avisos", "conta", "painel"]) assert.equal((await api(rota)).cookie, undefined, rota);
  });

  await t.test("confirmação pelo túnel, HTML seguro e link de uso único", async t => {
    process.env.CAIUAI_TUNNEL = "1";
    t.after(() => { process.env.CAIUAI_TUNNEL = ""; });
    const r = await api("inscricoes", { ...LOCAL, email: "Teste@example.org", whatsapp: "41999999999", aceite: true });
    assert.equal(r.status, 202);
    cookie = r.cookie;
    assert.equal(envios.length, 2);
    assert.ok((await registros()).every(x => x.aceite_versao === "2026-12-26" && x.aceite_em), "guarda quando e qual versão foi aceita");
    for (const e of envios) {
      const l = link(e.texto);
      if (e.canal === "email") {
        assert.match(e.html, /Rua &lt;teste&gt; &amp; A/);
        assert.doesNotMatch(e.html, /cancelar\?token/);
      }
      const pagina = await abrir(l, "GET");
      assert.equal(pagina.headers.get("referrer-policy"), "strict-origin");
      assert.match(await pagina.text(), /Rua &lt;teste&gt; &amp; A/);
      assert.equal((await abrir(l, "POST", { origin: "null" })).status, 403);
      assert.equal((await abrir(l, "POST", { origin: "https://outro.invalid" })).status, 403);
      assert.equal((await registros()).find(x => x.canal === e.canal).ativo, false);
      assert.equal((await abrir(l, "POST", { cookie, origin: "https://teste.invalid" })).status, 200);
      assert.equal((await abrir(l, "POST", { origin: "https://teste.invalid" })).status, 404);
    }
    assert.ok((await registros()).every(x => x.ativo && x.confirmado && !x.codigo));
    envios.length = 0;
  });

  await t.test("a primeira leitura só guarda a referência", async () => {
    fontes.copel = [energia({ id_ocorrencia: 99 })];
    await app.cicloEnergia();
    assert.equal(envios.length, 0);
    await normalizar();
    assert.deepEqual(canais(), ["email", "whatsapp"]);
    assert.match(envios[0].titulo ?? envios[0].texto, /Situação normalizada/);
    envios.length = 0;
  });

  await t.test("avisa a falta uma vez por canal e repete só o canal que falhou", async () => {
    falhar.add("whatsapp");
    fontes.copel = [energia({ id_ocorrencia: 2 })];
    await app.cicloEnergia();
    falhar.clear();
    await app.cicloEnergia();
    assert.deepEqual(canais(), ["email"], "a nova tentativa espera o intervalo");
    await adiantarFila();
    await app.cicloEnergia();
    assert.deepEqual(canais(), ["email", "whatsapp"]);
    const email = envios.find(e => e.canal === "email");
    assert.match(email.html, /Falha de energia elétrica/);
    assert.match(email.html, /cancelar\?token=/);
    assert.match(email.texto, /Sem previsão de retorno informada/);
    await app.cicloEnergia();
    assert.equal(envios.length, 2);
    envios.length = 0;
  });

  await t.test("mudança de previsão e agravamento", async () => {
    fontes.copel = [energia({ id_ocorrencia: 2, previsao_restabelecimento: "2026-12-26 15:00:00" })];
    await app.cicloEnergia();
    assert.deepEqual(canais(), ["email", "whatsapp"]);
    assert.match(envios[0].texto, /Previsão de retorno: 26\/12 às 18:00/);
    envios.length = 0;
    // Agravamento é opcional e começa desligado.
    fontes.copel = [energia({ id_ocorrencia: 2, qtd_consumidores: 500, previsao_restabelecimento: "2026-12-26 15:00:00" })];
    await app.cicloEnergia();
    assert.equal(envios.length, 0);
    envios.length = 0;
  });

  await t.test("fonte fora do ar ou lista vazia suspeita não viram normalização", async () => {
    fontes.copel = "fora";
    for (let i = 0; i < 3; i++) await app.cicloEnergia();
    assert.equal(envios.length, 0);
    fontes.copel = Array.from({ length: 25 }, (_, i) => energia({ id_ocorrencia: 2 + i, previsao_restabelecimento: "2026-12-26 15:00:00", qtd_consumidores: 500 }));
    await app.cicloEnergia();
    envios.length = 0;
    fontes.copel = [];
    for (let i = 0; i < 3; i++) await app.cicloEnergia();
    assert.equal(envios.length, 0);
    assert.equal((await api("saude")).corpo.fontes.find(f => f.fonte === "copel").falhas_seguidas, 3);
    // Uma única ausência também não basta.
    fontes.copel = [energia({ id_ocorrencia: 900, municipio: "IRATI" })];
    await app.cicloEnergia();
    assert.equal(envios.length, 0);
    await app.cicloEnergia();
    assert.deepEqual(canais(), ["email", "whatsapp"]);
    envios.length = 0;
  });

  await t.test("uma fonte fora do ar não segura os avisos da outra", async () => {
    fontes.sanepar = [];
    await app.cicloAgua();
    fontes.copel = "fora";
    await app.cicloEnergia();
    fontes.sanepar = [agua({ area: quadrado(...LOCAL.pontos[0]) })];
    await limparCacheAgua();
    await app.cicloAgua();
    assert.deepEqual(canais(), ["email", "whatsapp"]);
    assert.match(envios[0].texto, /Água \(Sanepar\): manutenção em execução/);
    envios.length = 0;
    fontes.sanepar = "fora";
    await limparCacheAgua();
    await app.cicloAgua();
    assert.equal(envios.length, 0);
    fontes.sanepar = [];
    for (let i = 0; i < 2; i++) { await limparCacheAgua(); await app.cicloAgua(); }
    assert.deepEqual(canais(), ["email", "whatsapp"]);
    envios.length = 0;
  });

  await t.test("pausa por canal, por prazo e retomada sem aviso antigo", async () => {
    const gerir = (acao, extra = {}, c = cookie) => api("inscricoes/meus", { ...NOME, acao, ...extra }, c);
    assert.equal((await gerir("pausar", { canal: "Fax" })).status, 400);
    assert.deepEqual((await gerir("remover", {}, "")).corpo, { canais: [], vinculados: 0 });
    fontes.copel = [];
    await app.cicloEnergia();
    let r = await gerir("pausar", { canal: "E-mail" });
    assert.equal(r.corpo.vinculados, 1);
    assert.deepEqual(r.corpo.canais.map(c => [c.canal, c.ativo]).sort(), [["E-mail", false], ["WhatsApp", true]]);
    r = await gerir("pausar", { canal: "WhatsApp", horas: 6 });
    assert.ok(new Date(r.corpo.canais.find(c => c.canal === "WhatsApp").pausadoAte) > new Date());
    fontes.copel = [energia({ id_ocorrencia: 50 })];
    await app.cicloEnergia();
    assert.equal(envios.length, 0);
    await gerir("retomar");
    await app.cicloEnergia();
    assert.equal(envios.length, 0, "a falta que começou durante a pausa não é avisada depois");
    await normalizar();
    envios.length = 0;
  });

  await t.test("copia canais confirmados com as preferências, sem mensagens nem duplicação", async () => {
    const preferencias = { eventos: ["falta_energia", "normalizado"], silencioInicio: 1320, silencioFim: 420, dias: [1, 2, 3], intervaloMin: 30, resumo: "nenhum", lembretes: [6] };
    assert.equal((await api("inscricoes/meus", { ...NOME, acao: "configurar", canal: "E-mail", preferencias }, cookie)).status, 200);
    for (const ruim of [{ eventos: ["x"] }, { dias: [] }, { dias: [7] }, { silencioInicio: 1500 }, { silencioInicio: null }, { intervaloMin: -1 }, { lembretes: [5] }]) {
      assert.equal((await api("inscricoes/meus", { ...NOME, acao: "configurar", preferencias: { ...preferencias, ...ruim } }, cookie)).status, 400, JSON.stringify(ruim));
    }
    const destino = { municipio: "Irati", rua: "Rua Jany Nunes Stoklos", pontos: [[-25.48, -50.63]] };
    const copiar = { acao: "copiar", origem: NOME, ...destino, email: "ignorar@example.org" };
    assert.equal((await api("inscricoes/meus", copiar)).status, 409);
    for (let i = 0; i < 2; i++) {
      const r = await api("inscricoes/meus", copiar, cookie);
      assert.equal(r.status, 200);
      assert.doesNotMatch(JSON.stringify(r.corpo), /@|token|controles/);
      const novas = (await registros()).filter(x => x.rua === destino.rua);
      assert.equal(novas.length, 2);
      assert.deepEqual(novas.find(x => x.canal === "email").dias, [1, 2, 3]);
      assert.equal(new Set((await registros()).map(x => x.token)).size, 4);
    }
    assert.equal(envios.length, 0);
    assert.equal((await api("inscricoes/meus", { municipio: "Irati", nome: destino.rua, acao: "remover" }, cookie)).corpo.vinculados, 2);
    assert.equal((await registros()).length, 2);
    await consulta("update inscricoes set eventos = '{falta_energia,falta_agua,normalizado,previsao,programada}', silencio_inicio = null, silencio_fim = null, dias = '{0,1,2,3,4,5,6}', intervalo_min = 0, lembretes = '{24,6,1}'");
  });

  await t.test("horário silencioso adia, e a falta resolvida nesse tempo não é enviada", async () => {
    fontes.copel = [];
    await app.cicloEnergia();
    // Silêncio o dia todo, menos um minuto que já passou.
    const agora = new Date(Date.now() - 3 * 3600000);
    const minuto = agora.getUTCHours() * 60 + agora.getUTCMinutes();
    await consulta("update inscricoes set silencio_inicio = $1, silencio_fim = $2", [(minuto + 1435) % 1440, (minuto + 1430) % 1440]);
    fontes.copel = [energia({ id_ocorrencia: 60 })];
    await app.cicloEnergia();
    assert.equal(envios.length, 0);
    const [fila] = await consulta("select * from avisos where status = 'pendente'");
    assert.ok(fila.proxima_em > new Date(Date.now() + 3600000));
    assert.equal(fila.tentativas, 0);
    await normalizar();
    await consulta("update inscricoes set silencio_inicio = null, silencio_fim = null");
    await adiantarFila();
    await app.cicloEnergia();
    assert.equal(envios.length, 0, "nem a falta vencida nem o retorno de algo nunca avisado");
  });

  await t.test("manutenção programada: primeiro aviso, lembretes e nada em dobro", async () => {
    const br = horas => new Date(Date.now() + (horas - 3) * 3600000).toISOString().replace(/(\d+)-(\d+)-(\d+)T(\d+:\d+).*/, "$3/$2/$1 $4");
    const parada = inicio => [agua({ area: quadrado(...LOCAL.pontos[0]), man_situacao: 1, man_previsao_inicio: inicio, man_previsao_fim: br(60), man_normalizacao_previsao: null })];
    const ler = async () => { await limparCacheAgua(); await app.cicloAgua(); };
    fontes.sanepar = [];
    await ler();
    fontes.sanepar = parada(br(30));
    await ler();
    assert.deepEqual(canais(), ["email", "whatsapp"]);
    assert.match(envios[0].texto, /manutenção prevista/);
    envios.length = 0;
    // O tempo passa: a mesma parada agora começa em 20h, depois em 5h.
    for (const [horas, prazo] of [[20, 24], [5, 6]]) {
      await consulta("update ocorrencias set inicio = $1 where servico = 'agua' and fim is null", [new Date(Date.now() + horas * 3600000)]);
      for (let i = 0; i < 2; i++) await ler();
      assert.deepEqual(canais(), ["email", "whatsapp"], `lembrete de ${prazo}h`);
      assert.match(envios.find(e => e.canal === "email").html, new RegExp(`em até ${prazo}h`));
      envios.length = 0;
    }
    fontes.sanepar = [];
    await ler(); await ler();
    envios.length = 0;
  });

  await t.test("ninguém dispara mensagem de teste pelo site", async () => {
    envios.length = 0;
    assert.equal((await api("inscricoes/meus", { ...NOME, acao: "testar", canal: "E-mail" }, cookie)).status, 400);
    await app.cicloEnergia();
    assert.equal(envios.length, 0);
  });

  await t.test("central junta os canais, marca como lida e não mostra avisos de outro navegador", async () => {
    fontes.copel = [energia({ id_ocorrencia: 70 })];
    await app.cicloEnergia();
    const { corpo } = await api("avisos?servico=energia", undefined, cookie);
    const item = corpo.itens[0];
    assert.equal(item.titulo, "Falha de energia elétrica");
    assert.deepEqual(item.canais.map(c => [c.canal, c.status]).sort(), [["E-mail", "aceito"], ["WhatsApp", "aceito"]]);
    assert.doesNotMatch(JSON.stringify(corpo), /@|token|5541/);
    assert.equal((await api("avisos")).corpo.itens.length, 0);
    const antes = corpo.naoLidas;
    await api("avisos/lidas", { ids: item.ids }, "");
    assert.equal((await api("avisos?servico=energia", undefined, cookie)).corpo.naoLidas, antes);
    await api("avisos/lidas", { ids: item.ids }, cookie);
    assert.equal((await api("avisos?servico=energia", undefined, cookie)).corpo.naoLidas, antes - 1);
    await normalizar();
    envios.length = 0;
  });

  await t.test("push: valida o destino, entrega, confirma e descarta assinatura vencida", async () => {
    const crypto = await import("node:crypto");
    const ecdh = crypto.createECDH("prime256v1");
    ecdh.generateKeys();
    const keys = { p256dh: ecdh.getPublicKey("base64url"), auth: crypto.randomBytes(16).toString("base64url") };
    const assinar = endpoint => api("push/assinar", { ...LOCAL, assinatura: { endpoint, keys } }, cookie);
    for (const ruim of ["http://fcm.googleapis.com/x", "https://127.0.0.1/x", "https://fcm.googleapis.com.evil.example/x", "https://fcm.googleapis.com:8443/x"]) {
      assert.equal((await assinar(ruim)).status, 400, ruim);
    }
    const r = await assinar("https://fcm.googleapis.com/fcm/send/abc");
    assert.equal(r.status, 200);
    assert.ok(r.corpo.canais.some(c => c.canal === "Desktop" && c.ativo));
    await app.cicloEnergia();
    fontes.copel = [energia({ id_ocorrencia: 80 })];
    await app.cicloEnergia();
    assert.deepEqual(canais(), ["email", "push", "whatsapp"]);
    const [aviso] = await consulta("select a.* from avisos a join inscricoes i on i.id = a.inscricao_id where canal = 'push'");
    // A confirmação do navegador pode chegar antes de o envio ser anotado.
    await consulta("update avisos set status = 'enviando', enviado_em = null where id = $1", [aviso.id]);
    await api("push/recebido", { codigo: aviso.codigo });
    const [entregue] = await consulta("select status, enviado_em from avisos where id = $1", [aviso.id]);
    assert.equal(entregue.status, "entregue");
    assert.ok(entregue.enviado_em);
    falhar.add("push").codigo = 410;
    await normalizar();
    const [recusado] = await consulta("select a.status, a.tentativas, a.proxima_em - now() < interval '11 seconds' as logo from avisos a join inscricoes i on i.id = a.inscricao_id where canal = 'push' order by a.id desc limit 1");
    assert.deepEqual(recusado, { status: "pendente", tentativas: 1, logo: true }, "410 em assinatura nova é tentado de novo, sem apagar");
    await consulta("update push_assinaturas set criada_em = criada_em - interval '11 minutes'");
    await adiantarFila();
    await app.cicloEnergia();
    falhar.clear();
    assert.equal((await registros()).filter(x => x.canal === "push").length, 0);
    envios.length = 0;
  });

  await t.test("pausa e exclusão durante a preparação do SMTP impedem o envio", async t => {
    const { default: mailer } = await import("nodemailer");
    const enviados = [];
    let acao;
    t.mock.method(mailer, "createTransport", async () => {
      if (acao) await api("inscricoes/meus", { ...NOME, acao, canal: "E-mail" }, cookie);
      return { sendMail: m => enviados.push(m) };
    });
    Object.assign(process.env, { RESEND_API_KEY: "", SMTP_HOST: "teste.invalid", SMTP_USER: "teste", SMTP_PASS: "teste" });
    t.after(() => { process.env.RESEND_API_KEY = "teste"; });
    fontes.copel = [energia({ id_ocorrencia: 90 })];
    await app.cicloEnergia();
    assert.equal(enviados.length, 1);
    await normalizar();
    assert.equal(enviados.length, 2);
    acao = "pausar";
    fontes.copel = [energia({ id_ocorrencia: 91 })];
    await app.cicloEnergia();
    acao = null;
    await api("inscricoes/meus", { ...NOME, acao: "retomar" }, cookie);
    await normalizar();
    acao = "remover";
    fontes.copel = [energia({ id_ocorrencia: 92 })];
    await app.cicloEnergia();
    assert.equal(enviados.length, 2);
    assert.ok(!(await registros()).some(x => x.canal === "email"));
  });

  await t.test("envio interrompido não é repetido, e a sexta falha encerra", async () => {
    await consulta("update avisos set status = 'cancelado' where status = 'pendente'");
    const [i] = await registros();
    const novo = async (chave, extra) => (await consulta(`insert into avisos (inscricao_id, chave, tipo, titulo, linhas, status, tentado_em, tentativas)
      values ($1, $2, 'resumo', 'x', '["x"]', $3, $4, $5) returning id`, [i.id, chave, ...extra]))[0].id;
    const preso = await novo("preso", ["enviando", new Date(Date.now() - 3600000), 1]);
    const ultimo = await novo("ultimo", ["pendente", null, 5]);
    envios.length = 0;
    falhar.add("whatsapp");
    await app.cicloEnergia();
    falhar.clear();
    const status = async id => (await consulta("select status from avisos where id = $1", [id]))[0].status;
    assert.equal(await status(preso), "falhou");
    assert.equal(await status(ultimo), "falhou");
    assert.equal(envios.length, 0);
  });

  await t.test("o resumo não diz que está normal onde faltam dados", async () => {
    const { gerarResumos } = await import("../servidor/avisos.js");
    const [antes] = await consulta("select id, municipio, resumo, ativo, confirmado, pausado_ate from inscricoes limit 1");
    await consulta("update inscricoes set municipio = 'Marechal Cândido Rondon', resumo = 'diario', ativo = true, confirmado = true, pausado_ate = null where id = $1", [antes.id]);
    await gerarResumos(new Date("2030-01-02T12:00:00Z"));
    const [{ linhas }] = await consulta("select linhas from avisos where inscricao_id = $1 and chave = 'resumo|2030-01-02'", [antes.id]);
    assert.match(linhas[0], /^Energia: nenhuma interrupção registrada\. Vale só para clientes da Copel/);
    assert.match(linhas[1], /^Água: sem dados\. A água de Marechal Cândido Rondon não é da Sanepar/);
    await consulta("delete from avisos where inscricao_id = $1 and chave = 'resumo|2030-01-02'", [antes.id]);
    await consulta("update inscricoes set municipio = $2, resumo = $3, ativo = $4, confirmado = $5, pausado_ate = $6 where id = $1",
      [antes.id, antes.municipio, antes.resumo, antes.ativo, antes.confirmado, antes.pausado_ate]);
  });

  await t.test("link vencido não ativa e a limpeza remove o pedido", async () => {
    await consulta("update inscricoes set solicitado_em = now() - interval '1 hour'");
    assert.equal((await api("inscricoes", { ...LOCAL, email: "nova@example.org", aceite: true })).status, 202);
    const { codigo } = (await registros()).find(x => x.codigo);
    await consulta("update inscricoes set expira = now() - interval '1 second' where codigo = $1", [codigo]);
    assert.equal((await abrir("/api/inscricoes/confirmar?token=" + codigo)).status, 404);
    await app.limpar();
    assert.ok(!(await registros()).some(x => x.codigo));
  });

  async function limparCacheAgua() {
    // A leitura de cada cidade vale por alguns minutos; o teste não espera por isso.
    const { esquecerAgua } = await import("../servidor/coleta.js");
    esquecerAgua();
  }
});
