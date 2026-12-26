// Entrega real de Web Push em um Chrome com perfil descartável: node homologacao/push-real.js
// Só o serviço de push é acessado de verdade. E-mail, WhatsApp e fontes continuam simulados.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { chromium } from "@playwright/test";
import pg from "pg";
import { apagarBanco, criarBanco } from "../testes/apoio.js";

const PORT = "3391";
const base = `http://localhost:${PORT}`;
const pasta = fs.mkdtempSync(path.join(os.tmpdir(), "caiuai-push-"));
for (const arq of ["package.json", "server.js", "provedores.js", "data/municipios_pr.json", "servidor", "migracoes", "homologacao", "dist"]) fs.cpSync(arq, path.join(pasta, arq), { recursive: true });
fs.symlinkSync(path.resolve("node_modules"), path.join(pasta, "node_modules"), "junction");
const banco = await criarBanco("push_real");
const filho = spawn(process.execPath, ["--import", "./homologacao/simulador.js", "server.js"], { cwd: pasta, stdio: ["ignore", fs.openSync(path.join(os.tmpdir(), "caiuai-push-real.log"), "w"), "inherit"],
  env: { ...process.env, PORT, CAIUAI_HOST: "127.0.0.1", CAIUAI_TUNNEL: "", PUBLIC_URL: base, DATABASE_URL: banco, FONTES_SIMULADAS: "1", PUSH_REAL: "1", COLETA_ENERGIA_MS: "2000" } });
const cliente = new pg.Client(banco);
let chrome;
try {
  while (!await fetch(`${base}/api/saude`).then(r => r.ok).catch(() => false)) await new Promise(r => setTimeout(r, 200));
  await cliente.connect();
  chrome = await chromium.launchPersistentContext(path.join(pasta, "perfil"), { channel: "chrome", headless: false, permissions: ["notifications"], ignoreDefaultArgs: ["--disable-background-networking", "--disable-component-update"] });
  const page = await chrome.newPage();
  await page.goto(`${base}/?municipio=Irati&rua=Rua+das+Flores&tipo=rua&pts=-25.4672,-50.6511`);
  await page.getByRole("button", { name: "Salvar local" }).click();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.getByRole("switch", { name: /^Desktop · Rua das Flores/ }).click();
  const inicio = Date.now();
  await page.getByText(/Avisos ativados/).waitFor({ timeout: 60_000 }).catch(async e => { console.log(await page.locator("#notificacoes").innerText()); throw e; });
  console.log(`ligar levou ${Date.now() - inicio} ms, canal no servidor: ${(await cliente.query("select 1 from inscricoes where canal = 'push'")).rowCount === 1}`);
  await page.getByRole("button", { name: "Testar Desktop" }).click({ timeout: 10_000 });
  const estado = async tipo => (await cliente.query("select status, erro, entregue_em - enviado_em as demora from avisos where tipo = $1", [tipo])).rows[0];
  const esperar = async (tipo, ate = Date.now() + 40_000) => {
    let e;
    while ((e = await estado(tipo))?.status !== "entregue" && Date.now() < ate) await new Promise(r => setTimeout(r, 300));
    return e;
  };
  console.log("teste:", await esperar("teste"));
  // Com nenhuma página do CaiuAI aberta, a falta precisa chegar do mesmo jeito.
  await page.goto("about:blank");
  // A primeira leitura do local só guarda a referência.
  for (const ate = Date.now() + 20_000; Date.now() < ate && !(await cliente.query("select 1 from inscricoes where canal = 'push' and estado ? 'energia'")).rowCount;) await new Promise(r => setTimeout(r, 300));
  fs.writeFileSync(path.join(pasta, "data/cenario.json"), JSON.stringify({ copel: [{ id_ocorrencia: 1, municipio: "Irati", bairro: "CENTRO", latitude: -25.4672, longitude: -50.6511,
    qtd_consumidores: 42, data_inicio: "2026-12-25 08:00:00", previsao_restabelecimento: null, status_equipe: null, eh_programada: false }] }));
  console.log("falta, com a página fechada:", await esperar("falta_energia"));
  await page.goto(base);
  if ((await estado("teste"))?.status !== "entregue" || (await estado("falta_energia"))?.status !== "entregue") process.exitCode = 1;
  console.log("mostradas:", await page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map(n => `${n.title} | ${n.body}`)));
} finally {
  await chrome?.close();
  await cliente.end().catch(() => {});
  if (filho.exitCode === null) { filho.kill(); await once(filho, "exit"); }
  await apagarBanco("push_real");
  fs.rmSync(path.join(pasta, "node_modules"), { force: true });
  fs.rmSync(pasta, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
}
