import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath, URL } from "node:url";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

/** Preenche a versão e a lista de arquivos do service worker. O mapa e a administração carregam sob demanda. */
function serviceWorker(): Plugin {
  return {
    name: "service-worker",
    apply: "build",
    enforce: "post",
    generateBundle(_, pacote) {
      const nomes = Object.keys(pacote).filter(n => n.startsWith("assets/"));
      const essenciais = nomes.filter(n => /^assets\/index-[\w-]+\.(js|css)$/.test(n) || /inter-latin-wght-normal/.test(n)).map(n => `/${n}`);
      const modelo = readFileSync("modelos/sw.js", "utf8");
      const versao = createHash("sha256").update([...nomes].sort().join() + modelo + readFileSync("index.html", "utf8")).digest("hex").slice(0, 12);
      this.emitFile({ type: "asset", fileName: "sw.js",
        source: modelo.replace("__VERSAO__", versao).replace("/*__ARQUIVOS__*/", essenciais.map(n => JSON.stringify(n)).join(", ")) });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), serviceWorker()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    proxy: {
      "/api": "http://127.0.0.1:3000",
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    // servidor/paginas.js lê daqui os arquivos que cada página carrega sob demanda.
    manifest: "pacotes.json",
  },
});
