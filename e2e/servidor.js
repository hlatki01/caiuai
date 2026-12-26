// Cada teste recebe um servidor próprio, em pasta descartável, sem o .env e com tudo simulado.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { test as base } from "@playwright/test";

export { expect } from "@playwright/test";

export const test = base.extend({
  servidor: [async ({}, use, info) => {
    const porta = 3200 + info.parallelIndex;
    const pasta = path.resolve(`.teste-e2e-${info.parallelIndex}`);
    fs.rmSync(pasta, { recursive: true, force: true });
    fs.mkdirSync(path.join(pasta, "data"), { recursive: true });
    for (const arq of ["package.json", "server.js", "provedores.js", "data/municipios_pr.json", "homologacao", "dist"]) {
      fs.cpSync(arq, path.join(pasta, arq), { recursive: true });
    }
    const url = `http://127.0.0.1:${porta}`;
    const filho = spawn(process.execPath, ["--import", "./homologacao/simulador.js", "server.js"], {
      cwd: pasta, stdio: ["ignore", "pipe", "inherit"],
      env: { ...process.env, PORT: String(porta), CAIUAI_HOST: "127.0.0.1", CAIUAI_TUNNEL: "",
        PUBLIC_URL: url, INTERVALO_MS: "5000", FONTES_SIMULADAS: "1" },
    });
    try {
      await new Promise((pronto, falhou) => {
        let saida = "";
        filho.stdout.on("data", parte => { if ((saida += parte).includes("caiuai em ")) pronto(); });
        filho.once("exit", codigo => falhou(new Error(`Servidor encerrou (${codigo}): ${saida}`)));
      });
      const envios = path.join(pasta, "data/envios-simulados.jsonl");
      await use({
        url,
        cenario: dados => fs.writeFileSync(path.join(pasta, "data/cenario.json"), JSON.stringify(dados)),
        envios: () => fs.existsSync(envios)
          ? fs.readFileSync(envios, "utf8").trim().split("\n").map(l => JSON.parse(l)) : [],
      });
    } finally {
      if (filho.exitCode === null) {
        filho.kill();
        await once(filho, "exit");
      }
      fs.rmSync(pasta, { recursive: true, force: true, maxRetries: 5 });
    }
  }, { auto: true }],
  baseURL: async ({ servidor }, use) => use(servidor.url),
  // Fontes do Google e mapas de fundo não fazem parte do que está sendo testado.
  context: async ({ context, servidor }, use) => {
    await context.route(url => url.origin !== servidor.url, rota => rota.abort());
    await use(context);
  },
});
