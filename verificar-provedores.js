import { transporteSMTP, evolution } from "./provedores.js";
process.loadEnvFile(new URL(".env", import.meta.url));
async function verificar(nome, fn) {
  try { console.log(nome, await fn()); }
  catch (err) {
    console.error(nome, err.code || (/^Evolution API HTTP/.test(err.message) ? err.message : "Falha de conexão"));
    process.exitCode = 1;
  }
}
await verificar("Mailu", async () => {
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) return "aguardando credenciais SMTP";
  const t = await transporteSMTP();
  await t.verify();
  return "autenticação SMTP confirmada";
});
await verificar("Evolution", async () => {
  if (!process.env.EVOLUTION_INSTANCE || !process.env.EVOLUTION_API_KEY) return "aguardando instância";
  const r = await evolution("instance/connectionState");
  if (r.instance?.state !== "open") process.exitCode = 1;
  return r.instance?.state || "estado desconhecido";
});
