import path from "node:path";
import { fileURLToPath } from "node:url";

try {
  process.loadEnvFile?.(path.join(path.dirname(fileURLToPath(import.meta.url)), ".env"));
} catch {
  // .env é opcional
}
const { iniciar, encerrar, servidor } = await import("./servidor/app.js");

export { servidor };
if (import.meta.main ?? (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))) {
  await iniciar();
  for (const sinal of ["SIGINT", "SIGTERM"]) process.once(sinal, () => encerrar().finally(() => process.exit()));
}
