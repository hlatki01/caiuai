// Carga controlada em um servidor local com tudo simulado: node homologacao/carga.js [conexões] [segundos]
// Nunca aponta para produção.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { apagarBanco, criarBanco } from "../testes/apoio.js";

const [conexoes, segundos] = [Number(process.argv[2]) || 40, Number(process.argv[3]) || 12];
const pasta = fs.mkdtempSync(path.join(os.tmpdir(), "caiuai-carga-"));
for (const arq of ["package.json", "server.js", "provedores.js", "data/municipios_pr.json", "servidor", "migracoes", "homologacao", "dist"]) fs.cpSync(arq, path.join(pasta, arq), { recursive: true });
fs.symlinkSync(path.resolve("node_modules"), path.join(pasta, "node_modules"), "junction");
// Volume parecido com o do estado em um dia comum.
const cidades = JSON.parse(fs.readFileSync("data/municipios_pr.json", "utf8")).filter(m => m.b?.length);
const copel = Array.from({ length: 900 }, (_, i) => {
  const m = cidades[i % cidades.length];
  const [bairro, latitude, longitude] = m.b[i % m.b.length];
  return { id_ocorrencia: i, municipio: m.n, bairro, latitude, longitude, qtd_consumidores: 1 + (i * 37) % 400, data_inicio: "2026-12-25 08:00:00", previsao_restabelecimento: null, status_equipe: null, eh_programada: false };
});
fs.writeFileSync(path.join(pasta, "data/cenario.json"), JSON.stringify({ copel }));
const PORT = "3390";
const filho = spawn(process.execPath, ["--import", "./homologacao/simulador.js", "server.js"], { cwd: pasta, stdio: ["ignore", "pipe", "inherit"],
  env: { ...process.env, PORT, CAIUAI_HOST: "127.0.0.1", CAIUAI_TUNNEL: "", PUBLIC_URL: `http://127.0.0.1:${PORT}`, DATABASE_URL: await criarBanco("carga"), FONTES_SIMULADAS: "1" } });
const base = `http://127.0.0.1:${PORT}`;
try {
  for (let ok = false; !ok;) {
    await new Promise(r => setTimeout(r, 200));
    ok = await fetch(`${base}/api/painel`).then(r => r.json()).then(d => d.energia.interrupcoes > 800).catch(() => false);
  }
  if (process.argv[4] === "manter") {
    console.log(`No ar em ${base}. Ctrl+C encerra.`);
    await once(filho, "exit");
  }
  const rotas = ["/", "/irati", "/api/painel", "/api/mapa-estado", "/api/cidade?cidade=curitiba", "/api/situacao?municipio=Irati&rua=Rua+A&pts=-25.4672,-50.6511",
    "/api/historico?municipio=Irati&rua=Rua+A&pts=-25.4672,-50.6511&servico=energia&periodo=30d", "/api/comunidade?municipio=Irati&nome=Rua+A&dispositivo=carga"];
  const tempos = new Map(rotas.map(r => [r, []]));
  let falhas = 0;
  const fim = Date.now() + segundos * 1000;
  await Promise.all(Array.from({ length: conexoes }, async (_, c) => {
    for (let i = c; Date.now() < fim; i++) {
      const rota = rotas[i % rotas.length];
      const t = performance.now();
      const r = await fetch(base + rota).catch(() => null);
      await r?.arrayBuffer();
      if (r?.ok) tempos.get(rota).push(performance.now() - t);
      else falhas++;
    }
  }));
  const p = (l, q) => Math.round(l.sort((a, b) => a - b)[Math.floor(l.length * q)] ?? 0);
  const total = [...tempos.values()].flat();
  console.log(`${conexoes} conexões, ${segundos} s: ${Math.round(total.length / segundos)} pedidos/s, ${falhas} falhas, p50 ${p(total, 0.5)} ms, p95 ${p(total, 0.95)} ms, p99 ${p(total, 0.99)} ms`);
  for (const [r, l] of tempos) console.log(`  p95 ${String(p(l, 0.95)).padStart(5)} ms  ${r.split("?")[0]}`);
} finally {
  if (filho.exitCode === null) { filho.kill(); await once(filho, "exit"); }
  await apagarBanco("carga");
  fs.rmSync(path.join(pasta, "node_modules"), { recursive: false, force: true });
  fs.rmSync(pasta, { recursive: true, force: true, maxRetries: 5 });
}
