import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { once } from "node:events";

test("ciclo de vida dos avisos", async t => {
  const pasta = fs.mkdtempSync(path.resolve(".teste-avisos-"));
  t.after(() => fs.rmSync(pasta, { recursive: true, force: true }));
  fs.mkdirSync(path.join(pasta, "data"));
  for (const arq of ["server.js", "provedores.js", "data/municipios_pr.json"]) fs.copyFileSync(arq, path.join(pasta, arq));
  const arquivo = path.join(pasta, "data/inscricoes.json");
  const registros = () => JSON.parse(fs.readFileSync(arquivo));
  Object.assign(process.env, { RESEND_API_KEY: "teste", EVOLUTION_SSH_HOST: "", EVOLUTION_API_URL: "https://teste.invalid",
    EVOLUTION_API_KEY: "teste", EVOLUTION_INSTANCE: "teste", PUBLIC_URL: "https://teste.invalid" });
  const { servidor, verificarInscricoes } = await import(pathToFileURL(path.join(pasta, "server.js")));
  servidor.listen(0, "127.0.0.1");
  await once(servidor, "listening");
  t.after(() => servidor.close());
  const base = "http://127.0.0.1:" + servidor.address().port;
  const http = global.fetch;
  await t.test("busca por bairro com nomes repetidos e filtro opcional de cidade", async () => {
    const buscar = async q => (await (await http(base + "/api/locais?q=" + encodeURIComponent(q))).json()).locais;
    const bairros = await buscar("bairro alto da glória");
    assert.ok(bairros.some(l => l.municipio === "Irati" && l.tipo === "bairro"));
    assert.ok(bairros.some(l => l.municipio === "Curitiba"));
    const filtrados = await buscar("bairro Centro, Irati");
    assert.equal(filtrados.length, 1);
    assert.equal(filtrados[0].municipio, "Irati");
    assert.equal(filtrados[0].pontos[0].length, 2);
  });
  await t.test("ruas homônimas de cidades diferentes do Paraná", async t => {
    t.mock.method(global, "fetch", async () => Response.json({ suggestions: [
      { text: "Rua A, Curitiba, Paraná, BRA", magicKey: "c" },
      { text: "Rua A, Irati, Paraná, BRA", magicKey: "i" },
      { text: "Rua A, Irati, Santa Catarina, BRA", magicKey: "s" },
    ] }));
    const { locais } = await (await http(base + "/api/locais?q=Rua%20A")).json();
    assert.deepEqual(locais.filter(l => l.tipo === "rua").map(l => l.municipio), ["Curitiba", "Irati"]);
  });
  await t.test("o bairro inclui a rua uma vez e o mapa separa histórico e faltas abertas", async () => {
    const chave = "r|IRATI|RUAJANYNUNESSTOKLOS";
    const referencia = { nome: "Rua Jany Nunes Stoklos", bairro: "VILLAGE SOLARIS", bairroPostal: "NHAPINDAZAL", ponto: [-25.48, -50.636] };
    fs.writeFileSync(path.join(pasta, "data/comunidade.json"), JSON.stringify({
      locais: { [chave]: referencia },
      relatos: [{ id: "a", servico: "agua", inicio: new Date().toISOString(), local: chave },
        { id: "b", servico: "energia", inicio: new Date().toISOString(), fim: new Date().toISOString(), local: chave }],
      sintomas: { [chave + "|agua"]: { agua_fraca: ["privado1", "privado2"] } },
    }));
    const obter = async url => (await http(base + "/api/" + url)).json();
    const bairro = await obter("comunidade?tipoLocal=bairro&municipio=Irati&nome=Village%20Solaris");
    assert.equal(bairro.abertos.length, 1);
    assert.equal(bairro.abertos[0].direto, false);
    assert.equal(bairro.historico[0].origem, referencia.nome);
    assert.equal(bairro.sintomas.agua.find(s => s.chave === "agua_fraca").total, 2);
    assert.equal(bairro.grafico.dia.at(-1).agua, 1);
    const postal = await obter("comunidade?tipoLocal=bairro&municipio=Irati&nome=Nhapindazal");
    assert.deepEqual(postal.historico, bairro.historico);
    assert.deepEqual(postal.sintomas, bairro.sintomas);
    assert.equal(postal.abertos[0].id, bairro.abertos[0].id);
    const mapa = await obter("mapa?municipio=Irati");
    assert.equal(mapa.pontos.length, 1);
    assert.equal(mapa.pontos[0].servicos.find(s => s.aberta).servico, "agua");
    assert.ok(!JSON.stringify(mapa).includes("privado"));
    assert.equal((await obter("mapa?municipio=Curitiba")).pontos.length, 0);
  });
  const mensagens = [];
  let falhar = false;
  t.mock.method(global, "fetch", async (url, options) => {
    const { text, html, number } = JSON.parse(options.body);
    mensagens.push({ text, html, canal: number ? "whatsapp" : "email" });
    return new Response("{}", { status: number && falhar ? 503 : 200 });
  });
  const cadastrar = (email, whatsapp) => http(base + "/api/inscricoes", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ municipio: "Curitiba", rua: "Rua <teste> & A", pontos: [[-25.4,-49.2]], email, whatsapp })
  });
  const abrir = (caminho, method = "POST", origin = process.env.PUBLIC_URL) =>
    http(base + caminho, { method, headers: method === "POST" ? { origin } : {} });
  const normal = { energia: { ok: true, interrupcoes: [] }, agua: { ok: true, paradas: [] } };
  const falta = { ...normal, energia: { ok: true, interrupcoes: [{ afeta: true, id: 1, bairro: "Centro" }] } };
  await t.test("o PC não cadastra avisos com links do servidor público", async t => {
    process.env.PUBLIC_URL = "https://caiuai.guilhermeh.me";
    t.after(() => { process.env.PUBLIC_URL = "https://teste.invalid"; });
    const config = await (await http(base + "/api/inscricoes/config")).json();
    assert.equal(config.sitePublico, process.env.PUBLIC_URL);
    assert.equal((await cadastrar("teste@example.org")).status, 409);
    assert.equal(mensagens.length, 0);
    assert.equal(fs.existsSync(arquivo), false);
  });
  let cookieCadastro;
  await t.test("confirmação pelo túnel, HTML seguro e link de uso único", async t => {
    const anterior = process.env.CAIUAI_TUNNEL;
    process.env.CAIUAI_TUNNEL = "1";
    t.after(() => {
      if (anterior === undefined) delete process.env.CAIUAI_TUNNEL;
      else process.env.CAIUAI_TUNNEL = anterior;
    });
    const resposta = await cadastrar("teste@example.org", "41999999999");
    assert.equal(resposta.status, 202);
    cookieCadastro = resposta.headers.get("set-cookie").split(";")[0];
    assert.equal(mensagens.length, 2);
    for (const msg of mensagens) {
      const link = msg.text.split("https://teste.invalid")[1];
      if (msg.canal === "email") {
        assert.ok(msg.html.includes(`href="https://teste.invalid${link}"`));
        assert.match(msg.html, /Rua &lt;teste&gt; &amp; A/);
        assert.doesNotMatch(msg.html, /cancelar\?token/);
      }
      const pagina = await abrir(link, "GET");
      assert.equal(pagina.headers.get("referrer-policy"), "strict-origin");
      assert.match(await pagina.text(), /Rua &lt;teste&gt; &amp; A/);
      assert.equal((await abrir(link, "POST", "null")).status, 403);
      assert.equal((await abrir(link, "POST", "https://outro.invalid")).status, 403);
      assert.equal(registros().find(s => s[msg.canal]).ativo, false);
      assert.equal((await http(base + link, { method: "POST", headers: { cookie: cookieCadastro, origin: process.env.PUBLIC_URL } })).status, 200);
      assert.equal((await abrir(link)).status, 404);
    }
    mensagens.length = 0;
  });
  await t.test("copia canais confirmados sem mensagens, duplicação ou vínculo com outro navegador", async () => {
    const origem = { municipio: "Curitiba", nome: "Rua <teste> & A", tipoLocal: "rua" };
    const destino = { municipio: "Irati", rua: "Rua Jany Nunes Stoklos", pontos: [[-25.4, -50.6]] };
    const agir = (dados, cookie = cookieCadastro) => http(base + "/api/inscricoes/meus", {
      method: "POST", headers: { cookie, "Content-Type": "application/json" }, body: JSON.stringify(dados),
    });
    const copiar = { acao: "copiar", origem, ...destino, email: "ignorar@example.org" };
    assert.equal((await agir(copiar, "")).status, 409);
    assert.equal((await agir({ ...origem, acao: "pausar", canal: "WhatsApp" })).status, 200);
    const originais = registros();
    for (let i = 0; i < 2; i++) {
      const r = await agir(copiar);
      assert.equal(r.status, 200);
      assert.doesNotMatch(await r.text(), /@|token|controles/);
      const novas = registros().filter(s => s.rua === destino.rua);
      assert.equal(novas.length, 2);
      assert.equal(novas.find(s => s.email === "teste@example.org").ativo, true);
      assert.equal(novas.find(s => s.whatsapp).ativo, false);
      assert.equal(new Set(registros().map(s => s.token)).size, 4);
    }
    assert.equal(mensagens.length, 0);
    assert.equal((await agir({ municipio: destino.municipio, nome: destino.rua, acao: "remover" })).status, 200);
    assert.deepEqual(registros(), originais);
    await agir({ ...origem, acao: "retomar" });
  });
  await t.test("pausa e retoma cada canal sem alterar os demais", async () => {
    const alterar = async (canal, acao, status = 200) => {
      const r = await http(base + "/api/inscricoes/meus", {
        method: "POST", headers: { cookie: cookieCadastro, "Content-Type": "application/json" },
        body: JSON.stringify({ municipio: "Curitiba", nome: "Rua <teste> & A", canal, acao }),
      });
      assert.equal(r.status, status);
      if (status === 200) assert.equal((await r.json()).vinculados, 1);
    };
    await alterar("Desktop", "pausar", 400);
    for (const canal of ["E-mail", "WhatsApp"]) {
      await alterar(canal, "pausar");
      const r = await http(base + "/api/inscricoes/meus", { headers: { cookie: cookieCadastro } });
      const { canais } = await r.json();
      assert.equal(canais.length, 2);
      for (const item of canais) assert.equal(item.ativo, item.canal !== canal);
      await verificarInscricoes(async () => normal);
      await verificarInscricoes(async () => falta);
      assert.deepEqual(mensagens.map(m => m.canal), [canal === "E-mail" ? "whatsapp" : "email"]);
      await alterar(canal, "retomar");
      assert.ok(registros().every(s => s.ativo));
      mensagens.length = 0;
    }
    await alterar("E-mail", "pausar");
    await alterar("E-mail", "retomar");
  });
  await t.test("repete apenas o canal que falhou", async () => {
    await verificarInscricoes(async () => normal);
    falhar = true;
    await verificarInscricoes(async () => falta);
    falhar = false;
    await verificarInscricoes(async () => falta);
    assert.deepEqual(mensagens.map(m => m.canal), ["email","whatsapp","whatsapp"]);
    assert.match(mensagens[0].html, /Falha de energia elétrica/);
    assert.ok(mensagens[0].html.includes("/cancelar?token=" + registros().find(s => s.email).token));
  });
  await t.test("falhas e leituras antigas não geram normalização", async () => {
    await verificarInscricoes(async () => ({ ...normal, energia: { ok: false } }));
    await verificarInscricoes(async () => ({ ...normal, agua: { ok: false } }));
    await verificarInscricoes(async () => ({ ...normal, energia: { ...normal.energia, erro: "cache" } }));
    assert.equal(mensagens.length, 3);
  });
  await t.test("preserva inclusão e cancelamento durante a consulta", async () => {
    const cancelar = "/api/inscricoes/cancelar?token=" + registros()[0].token;
    assert.equal((await abrir(cancelar, "GET")).headers.get("referrer-policy"), "strict-origin");
    assert.equal(registros().length, 2);
    let primeira = true;
    await verificarInscricoes(async () => {
      if (primeira) {
        primeira = false;
        await abrir(cancelar);
        await cadastrar("nova@example.org");
      }
      return normal;
    });
    assert.equal(registros().length, 2);
    assert.ok(registros().some(s => s.email === "nova@example.org" && !s.ativo));
    assert.equal(mensagens.length, 5);
    assert.match(mensagens.at(-1).text, /normalizada/);
  });
  await t.test("link expirado não ativa o canal", async () => {
    const lista = registros();
    const sub = lista.find(s => s.codigo);
    sub.expira = Date.now() - 1;
    fs.writeFileSync(arquivo, JSON.stringify(lista));
    assert.equal((await abrir("/api/inscricoes/confirmar?token=" + sub.codigo)).status, 404);
  });
  await t.test("controle dos avisos por navegador durante uma consulta", async () => {
    const gerenciar = async (acao, cookie = cookieCadastro) => {
      const resposta = await http(base + "/api/inscricoes/meus", {
        method: acao ? "POST" : "GET",
        headers: { cookie, "Content-Type": "application/json" },
        body: acao ? JSON.stringify({ municipio: "Curitiba", nome: "Rua <teste> & A", tipoLocal: "rua", acao }) : undefined,
      });
      assert.equal(resposta.status, 200);
      return resposta.json();
    };
    assert.deepEqual(await gerenciar("remover", ""), { canais: [], vinculados: 0 });
    const { canais } = await gerenciar();
    assert.equal(canais.length, 1);
    assert.equal(canais[0].canal, "WhatsApp");
    assert.equal(canais[0].ativo, true);
    const antes = mensagens.length;
    await verificarInscricoes(async () => {
      assert.equal((await gerenciar("pausar")).canais[0].ativo, false);
      assert.equal((await gerenciar("retomar")).canais[0].ativo, true);
      return falta;
    });
    assert.equal(registros().find(s => s.whatsapp).assinatura, undefined);
    await verificarInscricoes(async () => falta);
    assert.equal(mensagens.length, antes);
    assert.deepEqual(await gerenciar("remover"), { canais: [], vinculados: 1 });
    assert.deepEqual((await gerenciar()).canais, []);
  });
  await t.test("pausa e exclusão durante a preparação do SMTP impedem o envio", async t => {
    const cadastro = await cadastrar("smtp@example.org");
    assert.equal(cadastro.status, 202);
    const cookie = cadastro.headers.get("set-cookie").split(";")[0];
    const codigo = registros().find(s => s.email === "smtp@example.org").codigo;
    assert.equal((await abrir("/api/inscricoes/confirmar?token=" + codigo)).status, 200);
    const alterar = async acao => {
      const res = await http(base + "/api/inscricoes/meus", {
        method: "POST", headers: { cookie, "Content-Type": "application/json" },
        body: JSON.stringify({ acao, municipio: "Curitiba", nome: "Rua <teste> & A" }),
      });
      assert.equal((await res.json()).vinculados, 1);
    };
    const { default: mailer } = await import("nodemailer");
    const envios = [];
    let acao;
    const smtp = t.mock.method(mailer, "createTransport", async () => {
      if (acao) await alterar(acao);
      return { sendMail: msg => envios.push(msg) };
    });
    Object.assign(process.env, { RESEND_API_KEY: "", SMTP_HOST: "teste.invalid", SMTP_USER: "teste",
      SMTP_PASS: "teste", EMAIL_FROM: "teste@example.org" });
    await verificarInscricoes(async () => falta);
    await verificarInscricoes(async () => normal);
    assert.equal(envios.length, 1);
    assert.match(envios[0].html, /Situação normalizada/);
    assert.match(envios[0].text, /Para cancelar/);
    acao = "pausar";
    await verificarInscricoes(async () => falta);
    assert.equal(registros().find(s => s.email === "smtp@example.org").ativo, false);
    await verificarInscricoes(async () => falta);
    await alterar("retomar");
    await verificarInscricoes(async () => normal);
    acao = "remover";
    await verificarInscricoes(async () => falta);
    assert.ok(!registros().some(s => s.email === "smtp@example.org"));
    assert.equal(smtp.mock.callCount(), 3);
    assert.equal(envios.length, 1);
  });
});
