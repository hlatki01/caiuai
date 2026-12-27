import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { agua, energia, subir } from "./apoio.js";

const MODELO = `<html><head><script>var a = 1;</script><title>x</title>
<meta name="description" content="y" /><!--pagina--></head><body><div id="root"><!--conteudo--></div></body></html>`;

test("páginas públicas e ranking", async t => {
  const s = await subir("t_paginas");
  t.after(() => s.fechar());
  fs.mkdirSync("dist");
  fs.writeFileSync("dist/index.html", MODELO);
  fs.writeFileSync("dist/pacotes.json", JSON.stringify({ "index.html": { file: "assets/index.js", isEntry: true }, "_comum.js": { file: "assets/comum.js", css: ["assets/comum.css"] },
    "src/paginas/MapaEstado.tsx": { file: "assets/mapa.js", imports: ["index.html", "_comum.js"] }, "src/paginas/Ranking.tsx": { file: "assets/ranking.js" } }));
  const { app, fontes, consulta, api } = s;
  const abrir = async rota => { const r = await s.http(s.base + rota); return { status: r.status, html: await r.text(), csp: r.headers.get("content-security-policy") }; };

  await t.test("o mapa anuncia os próprios arquivos, e só eles", async () => {
    const { html } = await abrir("/mapa");
    for (const a of ["mapa.js", "comum.js", "comum.css"]) assert.match(html, new RegExp(`href="/assets/${a.replace(".", "\\.")}"`));
    assert.doesNotMatch(html, /assets\/(index|ranking)\.js/);
    assert.doesNotMatch((await abrir("/termos")).html, /preload/);
  });

  await t.test("antes da primeira leitura, a página não afirma que está normal", async () => {
    const { html } = await abrir("/irati");
    assert.match(html, /sem dados/);
    assert.doesNotMatch(html, /não registra interrupção/);
  });

  fontes.copel = [energia({ municipio: "IRATI", bairro: "CENTRO", qtd_consumidores: 1 }), energia({ id_ocorrencia: 2, municipio: "IRATI", bairro: '<script>alert(1)</script>', qtd_consumidores: 9 })];
  fontes.sanepar = [agua()];
  await app.cicloEnergia();

  await t.test("cidade, serviço e bairro têm título e texto próprios", async () => {
    const cidade = await abrir("/irati");
    assert.equal(cidade.status, 200);
    assert.match(cidade.html, /<title>Falta de energia e água em Irati agora \| CaiuAI<\/title>/);
    assert.match(cidade.html, /2 interrupções de energia em Irati, com 10 consumidores afetados/);
    assert.match(cidade.html, /<link rel="canonical" href="https:\/\/teste\.invalid\/irati" \/>/);
    assert.match(cidade.html, /BreadcrumbList/);
    assert.doesNotMatch(cidade.html, /<script>alert/);
    assert.match(cidade.csp, /script-src 'self' https:\/\/static\.cloudflareinsights\.com 'sha256-/);
    assert.match((await abrir("/agua/irati")).html, /<h1>Falta de água em Irati<\/h1>/);
    assert.match((await abrir("/irati/centro")).html, /Centro, Irati/);
    fontes.sanepar = [agua(), agua({ man_situacao: 1, man_motivo: "MANOBRA", man_previsao_inicio: "03/01/2099 00:01" })];
    await api("cidade?cidade=irati");
    assert.match((await abrir("/agua/irati")).html, /registra 1 interrupção de água em Irati, e há 1 programada\. Leitura/);
    const outra = (await abrir("/guarapuava")).html;
    assert.match(outra, /maioria recebe energia da Energisa Sul-Sudeste, que ainda não lemos: situação sem dados/);
    assert.doesNotMatch(outra, /não registra interrupção de energia/);
    const rondon = (await abrir("/marechal-candido-rondon")).html;
    assert.match(rondon, /parte de Marechal Cândido Rondon recebe energia de cooperativa rural, sem dados aqui/);
    assert.match(rondon, /não é da Sanepar[^<]*Situação sem dados/);
    assert.doesNotMatch(rondon, /não registra interrupção de água/);
  });

  await t.test("endereço inexistente responde 404 e fica fora dos buscadores", async () => {
    for (const rota of ["/cidade-que-nao-existe", "/irati/nada", "/energia/irati/centro/x", "/wp-admin"]) {
      const r = await abrir(rota);
      assert.equal(r.status, 404, rota);
      assert.match(r.html, /noindex/);
    }
    assert.match((await abrir("/admin")).html, /noindex/);
  });

  await t.test("mapa do site cobre as cidades e respeita o domínio", async () => {
    const xml = (await abrir("/sitemap.xml")).html;
    assert.match(xml, /<loc>https:\/\/teste\.invalid\/irati<\/loc>/);
    assert.match(xml, /\/irati\/centro</);
    assert.equal(xml.match(/\/energia\//g).length, 399);
    assert.match((await abrir("/robots.txt")).html, /Disallow: \/admin/);
  });

  await t.test("ranking só aparece com cobertura mínima e usa a população", async () => {
    assert.equal((await api("ranking?dias=7")).corpo.disponivel, false);
    const { ranking } = await import("../servidor/paginas.js");
    await consulta("update cobertura set inicio = now() - interval '7 days' where fonte = 'copel'");
    await consulta("delete from ocorrencias");
    await consulta(`insert into ocorrencias (servico, codigo, municipio, bairro, consumidores_max, inicio, fim, vista_em, vista_ultima) values
      ('energia', 'a', 'Irati', 'CENTRO', 100, now() - interval '3 hours', now() - interval '1 hour', now(), now()),
      ('energia', 'b', 'Curitiba', 'CENTRO', 100, now() - interval '3 hours', now() - interval '1 hour', now(), now())`);
    t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 11 * 60000 });
    const r = await ranking(7);
    t.mock.timers.reset();
    assert.equal(r.disponivel, true);
    assert.equal(r.cidades.length, 392);
    assert.ok(!r.cidades.some(c => c.nome === "Guarapuava"), "sem dados não é boa posição");
    assert.equal(r.cidades[0].nome, "Irati");
    assert.equal(r.cidades[0].horas, 200);
    assert.equal(r.cidades[0].indice, 3.4);
  });
});
