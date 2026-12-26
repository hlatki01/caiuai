// npm run deploy                 valida tudo e compara com o servidor, sem publicar
// npm run deploy -- --publicar   valida, faz cópia, publica, confere e reverte se algo falhar
// npm run deploy -- --reverter   volta à versão anterior (mantém os dados atuais)
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

// CAIUAI_SERVIDOR=homelab-lan usa a rede local quando o Tailscale está desligado.
const SERVIDOR = process.env.CAIUAI_SERVIDOR || "homelab";
const APP = "/home/hlatki/caiuai";
const SITE = "https://caiuai.guilhermeh.me";
const ITENS = ["server.js", "provedores.js", "verificar-provedores.js", "package.json", "package-lock.json",
  "Dockerfile", ".dockerignore", "compose.yaml", "servidor", "migracoes", "dist"];

function rodar(comando, args, { entrada, mostrar = true, shell = false } = {}) {
  return new Promise((ok, falhou) => {
    const p = spawn(shell ? [comando, ...args].join(" ") : comando, shell ? [] : args,
      { shell, stdio: [entrada ? "pipe" : "ignore", "pipe", "pipe"] });
    let saida = "";
    let erros = "";
    p.stdout.on("data", d => { saida += d; });
    p.stderr.on("data", d => { erros += d; });
    p.on("error", falhou);
    if (entrada) p.stdin.end(entrada);
    p.on("close", codigo => {
      if (codigo) return falhou(new Error(`${comando} ${args.join(" ")} falhou (${codigo})\n${(saida + erros).slice(-4000)}`));
      if (mostrar) console.log(`ok  ${[comando, ...args].join(" ").slice(0, 80)}`);
      ok(saida);
    });
  });
}
const npm = (...args) => rodar("npm", args, { shell: true });
const ssh = (comando, entrada) => rodar("ssh", ["-o", "BatchMode=yes", SERVIDOR, comando], { entrada, mostrar: false });
// Vai como arquivo: pela entrada padrão, o docker compose poderia consumir o resto do script.
async function remoto(...args) {
  const script = `${APP}-copias/publicar-remoto.sh`;
  await ssh(`umask 077; mkdir -p ${APP}-copias && cat > ${script}`, fs.readFileSync("publicar-remoto.sh"));
  await ssh(`umask 077; cat > ${APP}-copias/backup.sh.novo && chmod 700 ${APP}-copias/backup.sh.novo && mv ${APP}-copias/backup.sh.novo ${APP}-copias/backup.sh`, fs.readFileSync("backup.sh"));
  return ssh(`bash ${script} ${args.join(" ")} </dev/null`);
}

function arquivos(item) {
  return fs.statSync(item).isDirectory()
    ? fs.readdirSync(item).flatMap(nome => arquivos(path.posix.join(item, nome))) : [item];
}

async function conferirSite() {
  const pagina = fs.readFileSync("dist/index.html", "utf8");
  const pacote = pagina.match(/assets\/index-[\w-]+\.js/)[0];
  const testes = [
    ["/", async r => (await r.text()).includes(pacote)],
    ["/" + pacote, async r => (await r.text()) === fs.readFileSync(path.join("dist", pacote), "utf8")],
    ["/api/municipios?q=Irati", async r => (await r.json()).municipios.some(m => m.nome === "Irati")],
    ["/api/mapa?municipio=Irati", async r => Array.isArray((await r.json()).pontos)],
    ["/api/situacao?municipio=Irati&rua=Centro&bairro=Centro&pts=-25.4672,-50.6511", async r => !!(await r.json()).energia],
    ["/api/saude", async r => { const s = await r.json(); return s.ok && s.energiaAtual; }],
    ["/api/inscricoes/config", async r => { const c = await r.json(); return c.emailConfigurado && c.whatsappConfigurado; }],
  ];
  for (const [rota, confere] of testes) {
    const r = await fetch(SITE + rota, { signal: AbortSignal.timeout(25000), cache: "no-store" });
    if (!r.ok || !await confere(r)) throw new Error(`${rota} não respondeu como esperado (HTTP ${r.status})`);
    console.log(`ok  ${SITE}${rota.slice(0, 50)}`);
  }
}

const modo = process.argv[2];
if (modo === "--reverter") {
  console.log(await remoto("reverter", APP));
  process.exit();
}
if (modo && modo !== "--publicar") throw new Error(`Opção desconhecida: ${modo}`);

if ((await rodar("git", ["status", "--porcelain"], { mostrar: false })).trim()) {
  throw new Error("Há mudanças fora do git. Registre-as antes de publicar.");
}
const versao = (await rodar("git", ["describe", "--always", "--tags"], { mostrar: false })).trim();
await Promise.all([npm("test"), npm("run", "typecheck"), npm("audit", "--omit=dev"), npm("run", "build")]);
await npm("run", "test:e2e");

const manifesto = ITENS.flatMap(arquivos)
  .map(a => `${crypto.createHash("sha256").update(fs.readFileSync(a)).digest("hex")}  ${a}\n`).join("");
console.log((await ssh(`cd ${APP} && if [ -f .manifesto ]; then sha256sum -c --quiet .manifesto && echo "ok  servidor igual à última publicação: $(cat .versao)"; else echo "Aviso: primeira publicação com manifesto, sem versão para comparar."; fi`)).trim());
console.log(`Versão validada: ${versao}`);
if (!modo) {
  console.log("Nada foi publicado. Use: npm run deploy -- --publicar");
  process.exit();
}

const pasta = (await ssh("mktemp -d")).trim();
try {
  await new Promise((ok, falhou) => {
    const tar = spawn("tar", ["-czf", "-", ...ITENS], { stdio: ["ignore", "pipe", "inherit"] });
    const envio = spawn("ssh", ["-o", "BatchMode=yes", SERVIDOR, `tar xzf - -C ${pasta} && chmod -R u=rwX,go=rX ${pasta}`],
      { stdio: ["pipe", "inherit", "inherit"] });
    tar.stdout.pipe(envio.stdin);
    tar.on("error", falhou);
    envio.on("error", falhou);
    envio.on("close", c => c ? falhou(new Error("Falha ao enviar a versão")) : ok());
  });
  await ssh(`cat > ${pasta}/.manifesto`, manifesto);
  await ssh(`cat > ${pasta}/.versao`, versao + "\n");
  console.log(await remoto("publicar", APP, pasta));
} finally {
  await ssh(`rm -rf ${pasta}`);
}
try {
  await conferirSite();
} catch (erro) {
  console.error(`${erro.message}\nRevertendo...`);
  console.error(await remoto("reverter", APP));
  process.exit(1);
}
console.log(`Publicado e conferido: ${versao}`);
