// O que é comum a todas as rotas: respostas, corpo, cookies, limites e arquivos estáticos.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import zlib from "node:zlib";
import { publicUrl } from "./envio.js";

const brotli = promisify(zlib.brotliCompress);
const gzip = promisify(zlib.gzip);
const DIST = path.resolve("dist");
export const noTunel = () => process.env.CAIUAI_TUNNEL === "1";

/* -------------------------------- Respostas ------------------------------- */

async function comprimir(req, dados, qualidade) {
  const aceita = String(req.headers["accept-encoding"] || "");
  if (dados.length < 1024) return [dados, null];
  if (/\bbr\b/.test(aceita)) return [await brotli(dados, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: qualidade } }), "br"];
  if (/\bgzip\b/.test(aceita)) return [await gzip(dados), "gzip"];
  return [dados, null];
}

export async function responder(req, res, status, tipo, conteudo, cabecalhos = {}) {
  const [corpo, codificacao] = await comprimir(req, Buffer.from(conteudo), 4);
  res.writeHead(status, {
    "Content-Type": tipo, "Cache-Control": "no-store", Vary: "Accept-Encoding", "Content-Length": corpo.length,
    ...(codificacao && { "Content-Encoding": codificacao }), ...cabecalhos,
  });
  res.end(req.method === "HEAD" ? undefined : corpo);
}
export const responderJson = (req, res, status, corpo, cabecalhos) =>
  responder(req, res, status, "application/json; charset=utf-8", JSON.stringify(corpo), cabecalhos);

export function lerCorpoJson(req, limite = 16384) {
  return new Promise((resolve, reject) => {
    const partes = [];
    let total = 0;
    req.on("data", parte => {
      total += parte.length;
      if (total > limite) {
        reject(new Error("grande"));
        req.destroy();
        return;
      }
      partes.push(parte);
    });
    req.on("end", () => {
      try {
        const dados = JSON.parse(Buffer.concat(partes).toString("utf8") || "{}");
        if (!dados || typeof dados !== "object" || Array.isArray(dados)) throw new Error("json");
        resolve(dados);
      } catch {
        reject(new Error("json"));
      }
    });
    req.on("error", reject);
  });
}

/* --------------------------------- Cookies -------------------------------- */

const segura = () => publicUrl().startsWith("https:");
export const hash = valor => crypto.createHash("sha256").update(valor).digest("hex");

export function lerCookie(req, nome) {
  const completo = segura() ? `__Host-${nome}` : `${nome}-local`;
  const valor = (req.headers.cookie || "").split(";").map(x => x.trim()).find(x => x.startsWith(completo + "="))?.slice(completo.length + 1);
  return /^[a-f0-9]{64}$/.test(valor || "") ? valor : null;
}
export function gravarCookie(res, nome, valor, segundos, sameSite = "Lax") {
  const completo = segura() ? `__Host-${nome}` : `${nome}-local`;
  res.appendHeader("Set-Cookie", `${completo}=${valor}; Path=/; Max-Age=${segundos}; HttpOnly; SameSite=${sameSite}${segura() ? "; Secure" : ""}`);
}

/** Identifica o navegador por um cookie aleatório; o servidor só conhece o hash. Quem só consulta não recebe cookie: ele nasce no primeiro pedido que muda algo. */
export function controle(req, res) {
  const atual = lerCookie(req, "caiuai");
  const chave = atual ?? crypto.randomBytes(32).toString("hex");
  if (atual || req.method === "POST") gravarCookie(res, "caiuai", chave, 31536000);
  return hash(chave);
}

/* --------------------------------- Limites -------------------------------- */

// Por cliente, no túnel. Fora dele o cabeçalho da CDN não é confiável.
const limites = new Map();
export const ipDe = req => (noTunel() && req.headers["cf-connecting-ip"]) || req.socket.remoteAddress || "";

export function excedeuLimite(req, grupo, maximo, segundos) {
  const chave = `${grupo}|${ipDe(req)}`;
  const agora = Date.now();
  let janela = limites.get(chave);
  if (!janela || janela.ate <= agora) {
    janela = { ate: agora + segundos * 1000, total: 0 };
    limites.delete(chave);
    limites.set(chave, janela);
    if (limites.size > 20000) limites.delete(limites.keys().next().value);
  }
  return ++janela.total > maximo;
}

/* --------------------------------- Arquivos ------------------------------- */

const MIME = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml", ".ico": "image/x-icon", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};
const COMPRIMIVEL = new Set([".html", ".css", ".js", ".json", ".webmanifest", ".svg", ".txt"]);
const arquivos = new Map();

export const lerDist = relativo => fs.promises.readFile(path.join(DIST, relativo), "utf8");

export async function servirArquivo(req, res, relativo) {
  const caminho = path.resolve(DIST, `.${path.sep}${relativo}`);
  if (!caminho.startsWith(DIST + path.sep)) return responder(req, res, 403, MIME[".txt"], "Proibido");
  const ext = path.extname(caminho);
  const aceita = String(req.headers["accept-encoding"] || "");
  const variante = !COMPRIMIVEL.has(ext) ? "" : /\bbr\b/.test(aceita) ? "br" : /\bgzip\b/.test(aceita) ? "gzip" : "";
  const chave = `${variante}|${caminho}`;
  let arquivo = arquivos.get(chave);
  if (!arquivo) {
    let dados;
    try {
      dados = await fs.promises.readFile(caminho);
    } catch {
      return responder(req, res, 404, MIME[".txt"], "Não encontrado");
    }
    const [corpo, codificacao] = variante ? await comprimir(req, dados, 9) : [dados, null];
    arquivo = { corpo, codificacao, etag: `"${hash(dados).slice(0, 24)}"` };
    arquivos.set(chave, arquivo);
  }
  const cabecalhos = {
    ETag: arquivo.etag, Vary: "Accept-Encoding",
    // Os arquivos de assets/ têm o conteúdo no nome; os demais são sempre conferidos.
    "Cache-Control": relativo.startsWith("assets/") ? "public, max-age=31536000, immutable" : "no-cache",
  };
  if (req.headers["if-none-match"] === arquivo.etag) {
    res.writeHead(304, cabecalhos);
    return res.end();
  }
  res.writeHead(200, { ...cabecalhos, "Content-Type": MIME[ext] || "application/octet-stream", "Content-Length": arquivo.corpo.length,
    ...(arquivo.codificacao && { "Content-Encoding": arquivo.codificacao }) });
  res.end(req.method === "HEAD" ? undefined : arquivo.corpo);
}
