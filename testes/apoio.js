// Cada arquivo de teste usa um banco próprio, uma pasta própria e um fetch simulado.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { once } from "node:events";
import pg from "pg";
import { cocel, quadrado, sanepar } from "../homologacao/sanepar.js";

export { quadrado };

const RAIZ = path.resolve(import.meta.dirname, "..");
export const SERVIDOR_BANCO = process.env.BANCO_TESTE || "postgres://postgres:teste@127.0.0.1:5439";

export async function criarBanco(nome) {
  const c = new pg.Client(`${SERVIDOR_BANCO}/postgres`);
  await c.connect();
  await c.query(`drop database if exists ${nome} with (force)`);
  await c.query(`create database ${nome}`);
  await c.end();
  return `${SERVIDOR_BANCO}/${nome}`;
}
export async function apagarBanco(nome) {
  const c = new pg.Client(`${SERVIDOR_BANCO}/postgres`);
  await c.connect();
  await c.query(`drop database if exists ${nome} with (force)`);
  await c.end();
}

/**
 * Sobe o servidor no mesmo processo, sem as tarefas periódicas: cada teste chama os ciclos quando quer.
 * `fontes.copel`, `fontes.cocel` e `fontes.sanepar` são o que as fontes respondem; "fora" simula indisponibilidade.
 */
export async function subir(nome, arquivos = {}) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), "caiuai-"));
  fs.mkdirSync(path.join(pasta, "data"));
  fs.copyFileSync(path.join(RAIZ, "data/municipios_pr.json"), path.join(pasta, "data/municipios_pr.json"));
  for (const [arq, dados] of Object.entries(arquivos)) fs.writeFileSync(path.join(pasta, "data", arq), JSON.stringify(dados));
  process.chdir(pasta);
  Object.assign(process.env, { DATABASE_URL: await criarBanco(nome), PUBLIC_URL: "https://teste.invalid", CAIUAI_TUNNEL: "", PRAZO_AUSENCIA_MS: "0",
    RESEND_API_KEY: "teste", EMAIL_FROM: "teste@example.org", EVOLUTION_SSH_HOST: "", EVOLUTION_API_URL: "https://evolution.invalid",
    EVOLUTION_API_KEY: "teste", EVOLUTION_INSTANCE: "teste" });

  const real = globalThis.fetch;
  const fontes = { copel: [], cocel: [], sanepar: [] };
  const envios = [];
  const falhar = new Set();
  const resposta = (dados, monta) => (dados === "fora" ? new Response("", { status: 503 }) : Response.json(monta(dados)));
  globalThis.fetch = async (url, opcoes) => {
    const { hostname } = new URL(url);
    if (hostname === "127.0.0.1") return real(url, opcoes);
    if (hostname === "cdn.copel.com") return resposta(fontes.copel, ocorrencias => ({ ocorrencias }));
    if (hostname === "server.sanepar.com.br") return resposta(fontes.sanepar, l => sanepar(url, l));
    if (hostname === "apienergyview.useallcloud.com.br") return resposta(fontes.cocel, cocel);
    if (hostname === "geocode.arcgis.com" || hostname === "viacep.com.br") return Response.json({ suggestions: fontes.ruas ?? [], candidates: [] });
    const canal = hostname === "api.resend.com" ? "email" : hostname === "evolution.invalid" ? "whatsapp" : hostname === "fcm.googleapis.com" ? "push" : null;
    if (!canal) throw new Error(`Acesso externo no teste: ${hostname}`);
    if (falhar.has(canal)) return new Response("{}", { status: falhar.codigo ?? 503 });
    const corpo = canal === "push" ? {} : JSON.parse(opcoes.body);
    envios.push({ canal, para: corpo.number ?? corpo.to?.[0], titulo: corpo.subject, texto: corpo.text, html: corpo.html });
    return Response.json({});
  };

  const app = await import("../servidor/app.js");
  const banco = await import("../servidor/banco.js");
  await app.preparar();
  app.servidor.listen(0, "127.0.0.1");
  await once(app.servidor, "listening");
  const base = `http://127.0.0.1:${app.servidor.address().port}`;
  return {
    app, ...banco, base, fontes, envios, falhar, http: real,
    /** Devolve { status, corpo, cookie } de uma rota da API. */
    async api(rota, dados, cookie = "") {
      const r = await real(`${base}/api/${rota}`, dados === undefined ? { headers: { cookie } }
        : { method: "POST", headers: { cookie, "Content-Type": "application/json" }, body: JSON.stringify(dados) });
      return { status: r.status, corpo: await r.json(), cookie: r.headers.get("set-cookie")?.split(";")[0] };
    },
    async fechar() {
      app.servidor.close();
      app.servidor.closeAllConnections();
      await banco.fecharBanco();
      await apagarBanco(nome);
      process.chdir(RAIZ);
      fs.rmSync(pasta, { recursive: true, force: true });
      globalThis.fetch = real;
    },
  };
}

export const energia = (extra = {}) => ({ id_ocorrencia: 1, municipio: "CURITIBA", bairro: "CENTRO", latitude: -25.4, longitude: -49.2,
  qtd_consumidores: 10, data_inicio: "2026-12-25 08:00:00", previsao_restabelecimento: null, status_equipe: "Em deslocamento", eh_programada: false, ...extra });
export const agua = (extra = {}) => ({ man_protocolo: 1, man_situacao: 2, man_motivo: "ROMPIMENTO DE REDE", man_previsao_inicio: "26/12/2026 08:00",
  man_previsao_fim: "26/12/2026 18:00", man_normalizacao_previsao: "26/12/2026 22:00", ...extra });
