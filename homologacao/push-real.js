// Entrega real de Web Push em um perfil descartável: node homologacao/push-real.js [chrome|firefox|android]
// Android: exige um único aparelho no adb. Use um emulador, porque os dados do Chrome dele são apagados.
// Só o serviço de push é acessado de verdade. E-mail, WhatsApp e fontes continuam simulados.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { _android, chromium, firefox } from "@playwright/test";
import pg from "pg";
import { apagarBanco, criarBanco } from "../testes/apoio.js";

const NAVEGADORES = {
  chrome: pasta => chromium.launchPersistentContext(pasta, { channel: "chrome", headless: false, permissions: ["notifications"], ignoreDefaultArgs: ["--disable-background-networking", "--disable-component-update"] }),
  // O Firefox do Playwright vem com o serviço da Mozilla desligado.
  firefox: pasta => firefox.launchPersistentContext(pasta, { headless: false, firefoxUserPrefs: { "dom.push.enabled": true, "dom.push.connection.enabled": true,
    "dom.push.serverURL": "wss://push.services.mozilla.com/", "permissions.default.desktop-notification": 1 } }),
  android: async () => {
    const [aparelho, outro] = await _android.devices();
    if (!aparelho || outro) throw new Error("Deixe exatamente um aparelho Android no adb.");
    if (!aparelho.serial().startsWith("emulator-")) throw new Error("Só em emulador: os dados do Chrome são apagados.");
    await aparelho.shell("pm clear com.android.chrome");
    // Sem isto o Chrome ignora as opções e para na tela de boas-vindas.
    await aparelho.shell("am set-debug-app --persistent com.android.chrome");
    await aparelho.shell("pm grant com.android.chrome android.permission.POST_NOTIFICATIONS");
    spawnSync("adb", ["-s", aparelho.serial(), "reverse", `tcp:${PORT}`, `tcp:${PORT}`]);
    return aparelho.launchBrowser({ permissions: ["notifications"] });
  },
};
const abrirNavegador = NAVEGADORES[process.argv[2] ?? "chrome"];
if (!abrirNavegador) throw new Error(`Escolha entre ${Object.keys(NAVEGADORES).join(", ")}.`);

const PORT = "3391";
const base = `http://localhost:${PORT}`;
const pasta = fs.mkdtempSync(path.join(os.tmpdir(), "caiuai-push-"));
for (const arq of ["package.json", "server.js", "provedores.js", "data/municipios_pr.json", "servidor", "migracoes", "homologacao", "dist"]) fs.cpSync(arq, path.join(pasta, arq), { recursive: true });
fs.symlinkSync(path.resolve("node_modules"), path.join(pasta, "node_modules"), "junction");
const banco = await criarBanco("push_real");
const filho = spawn(process.execPath, ["--import", "./homologacao/simulador.js", "server.js"], { cwd: pasta, stdio: ["ignore", fs.openSync(path.join(os.tmpdir(), "caiuai-push-real.log"), "w"), "inherit"],
  env: { ...process.env, PORT, CAIUAI_HOST: "127.0.0.1", CAIUAI_TUNNEL: "", PUBLIC_URL: base, DATABASE_URL: banco, FONTES_SIMULADAS: "1", PUSH_REAL: "1", COLETA_ENERGIA_MS: "2000" } });
const cliente = new pg.Client(banco);
let navegador;
try {
  while (!await fetch(`${base}/api/saude`).then(r => r.ok).catch(() => false)) await new Promise(r => setTimeout(r, 200));
  await cliente.connect();
  navegador = await abrirNavegador(path.join(pasta, "perfil"));
  const page = await navegador.newPage();
  await page.goto(`${base}/?municipio=Irati&rua=Rua+das+Flores&tipo=rua&pts=-25.4672,-50.6511`);
  // A página rola sozinha até o resultado: clicar durante a rolagem erra o botão.
  await page.waitForTimeout(2000);
  await page.getByRole("button", { name: "Salvar local" }).click();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.getByRole("switch", { name: /^Desktop · Rua das Flores/ }).click().catch(async e => { console.log(await page.evaluate(() => [Notification.permission, "PushManager" in window]), await page.locator("#notificacoes").innerText()); throw e; });
  const inicio = Date.now();
  await page.getByText(/Avisos ativados/).waitFor({ timeout: 60_000 }).catch(async e => { console.log(await page.locator("#notificacoes").innerText()); throw e; });
  console.log(`ligar levou ${Date.now() - inicio} ms, canal no servidor: ${(await cliente.query("select 1 from inscricoes where canal = 'push'")).rowCount === 1}`);
  await cliente.query("insert into avisos (inscricao_id, chave, tipo, titulo, linhas) select id, 'teste', 'teste', 'Notificação de teste', '[\"TESTE\"]' from inscricoes where canal = 'push'");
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
} catch (e) {
  console.log("FALHOU:", e.message);
  process.exitCode = 1;
} finally {
  await navegador?.close();
  await cliente.end().catch(() => {});
  if (filho.exitCode === null) { filho.kill(); await once(filho, "exit"); }
  await apagarBanco("push_real");
  fs.rmSync(path.join(pasta, "node_modules"), { force: true });
  fs.rmSync(pasta, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
}
