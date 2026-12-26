import { createServer } from "node:net";
import { spawn } from "node:child_process";
import { once } from "node:events";

export async function transporteSMTP() {
  const { default: nodemailer } = await import("nodemailer");
  const port = Number(process.env.SMTP_PORT) || 465;
  const secure = port === 465 || process.env.SMTP_SECURE === "true";
  const user = process.env.SMTP_USER;
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST, port, secure, requireTLS: !secure,
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000,
    auth: user ? { user, pass: process.env.SMTP_PASS } : undefined,
  });
}

// Encaminha somente a requisição atual pelo SSH, sem expor uma porta na rede.
export async function evolution(rota, dados) {
  const host = process.env.EVOLUTION_SSH_HOST;
  const destino = new URL(process.env.EVOLUTION_API_URL);
  const instancia = encodeURIComponent(process.env.EVOLUTION_INSTANCE);
  const url = new URL(destino);
  url.pathname = url.pathname.replace(/\/+$/, "") + "/" + rota + "/" + instancia;
  let ponte;
  let canal;
  try {
    if (host) {
      if (!/^[a-zA-Z0-9][\w.-]*$/.test(host) || destino.protocol !== "http:") throw Error("Configuração SSH inválida");
      ponte = createServer(socket => {
        canal = spawn("ssh", ["-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=yes",
          "-o", "ConnectTimeout=7", "-W", destino.hostname + ":" + (destino.port || "80"), host],
          { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });
        canal.on("error", () => socket.destroy());
        canal.stdin.on("error", () => socket.destroy());
        socket.on("error", () => canal.kill());
        socket.pipe(canal.stdin);
        canal.stdout.pipe(socket);
        canal.on("close", () => socket.end());
      });
      ponte.listen(0, "127.0.0.1");
      await once(ponte, "listening");
      url.hostname = "127.0.0.1";
      url.port = String(ponte.address().port);
    }
    const resp = await fetch(url.href, {
      method: dados ? "POST" : "GET",
      headers: { apikey: process.env.EVOLUTION_API_KEY, "Content-Type": "application/json", Connection: "close" },
      body: dados ? JSON.stringify(dados) : undefined,
      signal: AbortSignal.timeout(20000), redirect: "error",
    });
    if (!resp.ok) throw Error("Evolution API HTTP " + resp.status);
    return resp.json();
  } finally {
    ponte?.close();
    canal?.kill();
  }
}
