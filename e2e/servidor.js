// Cada teste recebe um servidor e um banco próprios, em pasta descartável, sem o .env e com tudo simulado.
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { test as base } from "@playwright/test";
import pg from "pg";
import { apagarBanco, criarBanco } from "../testes/apoio.js";

export { expect } from "@playwright/test";

export const test = base.extend({
  /** O que as fontes respondem já na primeira leitura. */
  cenarioInicial: [{}, { option: true }],
  /** A escolha no aviso de privacidade. Nulo: primeira visita, com o aviso na tela. */
  contagem: ["sim", { option: true }],
  servidor: [async ({ cenarioInicial }, use, info) => {
    // Porta livre dada pelo sistema: numa fixa, outro programa da máquina responderia quando o teste derruba o servidor.
    const sonda = net.createServer().listen(0, "127.0.0.1");
    await once(sonda, "listening");
    const porta = sonda.address().port;
    await new Promise(ok => sonda.close(ok));
    const nome = `e2e_${info.parallelIndex}`;
    const pasta = path.resolve(`.teste-e2e-${info.parallelIndex}`);
    fs.rmSync(pasta, { recursive: true, force: true });
    fs.mkdirSync(path.join(pasta, "data"), { recursive: true });
    for (const arq of ["package.json", "server.js", "provedores.js", "data/municipios_pr.json", "servidor", "migracoes", "homologacao", "dist"]) {
      fs.cpSync(arq, path.join(pasta, arq), { recursive: true });
    }
    const gravarCenario = dados => {
      const arquivo = path.join(pasta, "data/cenario.json");
      fs.writeFileSync(arquivo + ".tmp", JSON.stringify(dados));
      fs.renameSync(arquivo + ".tmp", arquivo);
    };
    gravarCenario(cenarioInicial);
    const banco = await criarBanco(nome);
    const url = `http://127.0.0.1:${porta}`;
    const filho = spawn(process.execPath, ["--import", "./homologacao/simulador.js", "server.js"], {
      cwd: pasta, stdio: ["ignore", "pipe", "inherit"],
      env: { ...process.env, PORT: String(porta), CAIUAI_HOST: "127.0.0.1", CAIUAI_TUNNEL: "", PUBLIC_URL: url, DATABASE_URL: banco,
        COLETA_ENERGIA_MS: "700", PRAZO_AUSENCIA_MS: "0", COLETA_AGUA_MS: "700", FONTES_SIMULADAS: "1" },
    });
    const cliente = new pg.Client(banco);
    try {
      await new Promise((pronto, falhou) => {
        let saida = "";
        filho.stdout.on("data", parte => { if ((saida += parte).includes("servidor_no_ar")) pronto(); });
        filho.once("exit", codigo => falhou(new Error(`Servidor encerrou (${codigo}): ${saida}`)));
      });
      await cliente.connect();
      const envios = path.join(pasta, "data/envios-simulados.jsonl");
      const saude = async () => (await fetch(`${url}/api/saude`)).json();
      const servidor = {
        url,
        sql: async (texto, valores) => (await cliente.query(texto, valores)).rows,
        /** Muda as fontes e espera `leituras` novas leituras da Copel. */
        async cenario(dados, leituras = 2) {
          gravarCenario(dados);
          await servidor.esperarLeituras(leituras);
        },
        async esperarLeituras(quantas) {
          let ultima = (await saude()).fontes.find(f => f.fonte === "copel")?.ultima_tentativa;
          for (let vistas = 0; vistas < quantas;) {
            await new Promise(r => setTimeout(r, 100));
            const atual = (await saude()).fontes.find(f => f.fonte === "copel")?.ultima_tentativa;
            if (atual !== ultima) { ultima = atual; vistas++; }
          }
        },
        /** Derruba o servidor de verdade: vale como falta de rede em todos os navegadores. */
        async derrubar() {
          filho.kill();
          await once(filho, "exit");
        },
        /** Cria o acesso pelo mesmo comando usado no servidor. */
        async criarAdmin(nome, papel) {
          const saida = execFileSync(process.execPath, ["servidor/criar-admin.js", nome, papel], { cwd: pasta, encoding: "utf8", env: { ...process.env, DATABASE_URL: banco } });
          return { nome, senha: saida.match(/Senha: (\S+)/)[1] };
        },
        // A última linha pode estar sendo gravada: só valem as que já terminaram.
        envios: () => (fs.existsSync(envios) ? fs.readFileSync(envios, "utf8").split("\n").slice(0, -1).map(l => JSON.parse(l)) : []),
      };
      await servidor.esperarLeituras(1);
      await use(servidor);
    } finally {
      await cliente.end().catch(() => {});
      if (filho.exitCode === null && !filho.signalCode) {
        filho.kill();
        await once(filho, "exit");
      }
      await apagarBanco(nome);
      fs.rmSync(pasta, { recursive: true, force: true, maxRetries: 5 });
    }
  }, { auto: true }],
  baseURL: async ({ servidor }, use) => use(servidor.url),
  // Mapas de fundo não fazem parte do que está sendo testado.
  context: async ({ context, servidor, contagem }, use) => {
    if (contagem) await context.addInitScript(v => { try { localStorage.setItem("contagem-de-visitas", v); } catch { /* página em branco */ } }, contagem);
    await context.route(url => url.origin !== servidor.url, rota => rota.abort());
    await use(context);
  },
});
