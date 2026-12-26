// Carregado com `node --import` antes do server.js, somente em testes e homologação.
// Nenhuma mensagem sai daqui: todo envio vai para o arquivo ENVIOS_SIMULADOS.
// Com FONTES_SIMULADAS=1, Copel, Cocel, Sanepar, Esri, Photon e ViaCEP também são simuladas,
// e data/cenario.json escolhe o que elas respondem.
import { cocel, sanepar } from "./sanepar.js";
import fs from "node:fs";
import path from "node:path";

const DADOS = path.resolve("data");
const ENVIOS = process.env.ENVIOS_SIMULADOS || path.join(DADOS, "envios-simulados.jsonl");
const fetchReal = globalThis.fetch;
const soLeitura = new Set([
  "cdn.copel.com", "apienergyview.useallcloud.com.br", "server.sanepar.com.br", "geocode.arcgis.com", "photon.komoot.io", "viacep.com.br",
]);

// Valores que não funcionam em nenhum provedor, caso o simulador deixe de ser carregado.
Object.assign(process.env, {
  RESEND_API_KEY: "simulado", EMAIL_FROM: "caiuai <homologacao@caiuai.invalid>",
  EVOLUTION_API_URL: "https://evolution.invalid", EVOLUTION_API_KEY: "simulado",
  EVOLUTION_INSTANCE: "simulado", EVOLUTION_SSH_HOST: "",
});

function cenario() {
  try {
    return JSON.parse(fs.readFileSync(path.join(DADOS, "cenario.json"), "utf8"));
  } catch (erro) {
    if (erro.code === "ENOENT") return {};
    throw erro;
  }
}

function fonte(url) {
  const c = cenario();
  if (url.hostname === "cdn.copel.com") {
    return c.copel === "fora" ? new Response("", { status: 503 }) : Response.json({ ocorrencias: c.copel ?? [] });
  }
  if (url.hostname === "apienergyview.useallcloud.com.br") return Response.json(cocel(c.cocel ?? []));
  if (url.hostname === "server.sanepar.com.br") {
    return c.sanepar === "fora" ? new Response("", { status: 503 })
      : Response.json(sanepar(url, c.sanepar ?? []));
  }
  if (url.hostname === "geocode.arcgis.com") {
    const ruas = [
      { rua: "Rua das Flores", cidade: "Curitiba", lat: -25.4316, lon: -49.2719 },
      { rua: "Rua das Flores", cidade: "Irati", lat: -25.4672, lon: -50.6511 },
    ];
    const endereco = r => `${r.rua}, ${r.cidade}, Paraná, BRA`;
    if (url.pathname.endsWith("/suggest")) {
      const q = url.searchParams.get("text").toLowerCase();
      return Response.json({ suggestions: ruas.filter(r => endereco(r).toLowerCase().includes(q))
        .map(r => ({ text: endereco(r), magicKey: r.cidade })) });
    }
    if (url.pathname.endsWith("/findAddressCandidates")) {
      const chave = url.searchParams.get("magicKey");
      const texto = url.searchParams.get("SingleLine").toLowerCase();
      return Response.json({ candidates: ruas
        .filter(r => chave ? r.cidade === chave : texto.includes(r.rua.toLowerCase()) && texto.includes(r.cidade.toLowerCase()))
        .map(r => ({ address: endereco(r), location: { x: r.lon, y: r.lat },
          attributes: { City: r.cidade, Addr_type: "StreetName", ShortLabel: r.rua } })) });
    }
    return Response.json({ address: { City: "Irati", Address: "Rua das Flores" } });
  }
  return Response.json(url.hostname === "viacep.com.br" ? [] : { features: [] });
}

globalThis.fetch = async (entrada, opcoes) => {
  const url = new URL(entrada);
  if (url.hostname === "api.resend.com" || url.hostname === "evolution.invalid") {
    const corpo = JSON.parse(opcoes.body);
    const envio = corpo.number
      ? { canal: "whatsapp", para: corpo.number, texto: corpo.text }
      : { canal: "email", para: corpo.to[0], assunto: corpo.subject, texto: corpo.text, html: corpo.html };
    fs.appendFileSync(ENVIOS, JSON.stringify(envio) + "\n");
    return Response.json({});
  }
  if (["127.0.0.1", "localhost"].includes(url.hostname)) return fetchReal(entrada, opcoes);
  // Só homologacao/push-real.js liga isto, para o próprio navegador descartável.
  if (process.env.PUSH_REAL === "1" && /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com)$/.test(url.hostname)) return fetchReal(entrada, opcoes);
  if (!soLeitura.has(url.hostname)) throw new Error(`Simulador: acesso externo bloqueado (${url.hostname})`);
  return process.env.FONTES_SIMULADAS === "1" ? fonte(url) : fetchReal(entrada, opcoes);
};
console.log("SIMULADOR ATIVO: nenhuma mensagem real será enviada.");
