// Uso no servidor: docker compose exec caiuai node servidor/criar-admin.js <nome> <admin|moderador>
import fs from "node:fs";

if (fs.existsSync(".env")) process.loadEnvFile();
const { criarAdmin } = await import("./admin.js");
const { fecharBanco } = await import("./banco.js");
try {
  const { nome, senha, totp } = await criarAdmin(process.argv[2], process.argv[3]);
  console.log(`\nAcesso criado para ${nome}. Anote agora: estes dados não aparecem de novo.\n\nSenha: ${senha}\nAutenticador, digite a chave: ${totp.match(/.{4}/g).join(" ")}\nOu use o endereço: otpauth://totp/CaiuAI:${nome}?secret=${totp}&issuer=CaiuAI\n`);
} catch (erro) {
  console.error(erro.message);
  process.exitCode = 1;
} finally {
  await fecharBanco();
}
