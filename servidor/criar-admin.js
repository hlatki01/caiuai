// Uso no servidor: docker compose exec caiuai node servidor/criar-admin.js <nome> <admin|moderador>
import fs from "node:fs";

if (fs.existsSync(".env")) process.loadEnvFile();
const { criarAdmin } = await import("./admin.js");
const { fecharBanco } = await import("./banco.js");
try {
  const { nome, senha } = await criarAdmin(process.argv[2], process.argv[3]);
  console.log(`\nAcesso criado para ${nome}. Anote agora: a senha não aparece de novo.\n\nSenha: ${senha}\n`);
} catch (erro) {
  console.error(erro.message);
  process.exitCode = 1;
} finally {
  await fecharBanco();
}
