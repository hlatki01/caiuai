// Páginas públicas de cidade e bairro, ranking e o que os buscadores leem.
import fs from "node:fs";
import path from "node:path";
import { consulta, uma } from "./banco.js";
import { aguaAtualizadaEm, atinge, atingeAgua, energiaListada, leituraDaEnergia } from "./coleta.js";
import { radarAberto } from "./comunidade.js";
import { distribuidora, ressalvaDaAgua } from "./distribuidoras.js";
import { bairroPorSlug, MUNICIPIOS, municipioPorSlug } from "./enderecos.js";
import { publicUrl } from "./envio.js";
import { ocorrenciasDoLocal, periodosMonitorados, resumir, soma } from "./estatisticas.js";
import { hash, lerDist, noTunel, responder } from "./http.js";
import { compacto, escapar, formatarQuando, memorizar, slug } from "./util.js";

const DIA = 86400000;
const numero = n => n.toLocaleString("pt-BR");
const titulo = b => b.toLowerCase().replace(/(^|[\s\-/])([a-zà-ú])/g, (_m, a, c) => a + c.toUpperCase());
const contar = (n, um, varios) => `${numero(n)} ${n === 1 ? um : varios}`;

/* ------------------------------ Cidade e bairro --------------------------- */

const emCurso = o => new Date(o.inicio) <= new Date();

export async function dadosDaCidade(cidade, bairroSlug = null) {
  const m = municipioPorSlug(cidade);
  const b = m && bairroSlug ? bairroPorSlug(m, bairroSlug) : null;
  if (!m || (bairroSlug && !b)) return null;
  const agora = Date.now();
  const local = b && { municipio: m.nome, pontos: [[b.lat, b.lon]], bairro: b.bairro };
  const abertas = energiaListada().filter(o => o.municipio === m.nome && (!b || atinge(o, m.nome, local.pontos, b.bairro)));
  const [monitorado, passadas, radar, agua, relatos] = await Promise.all([
    periodosMonitorados("energia", m.nome, agora - 30 * DIA, agora),
    b ? ocorrenciasDoLocal("energia", local, agora - 30 * DIA, agora)
      : consulta("select * from ocorrencias where servico = 'energia' and municipio = $1 and inicio <= now() and coalesce(fim, vista_ultima) > now() - interval '30 days'", [m.nome]),
    radarAberto(m.nome),
    consulta("select municipio, bairro, inicio, previsao, situacao, motivo, area from ocorrencias where servico = 'agua' and fim is null and municipio = $1 order by inicio", [m.nome]),
    uma("select count(*) as n from relato_confirmacoes c join relatos r on r.id = c.relato_id where r.municipio = $1 and ($2::text is null or upper(r.bairro) = upper($2)) and not r.oculto and c.em > now() - interval '24 hours'", [m.nome, b?.bairro ?? null]),
  ]);
  const { quantidade, mediaMs, maiorMs, monitoradoMs } = resumir(passadas, monitorado, agora - 30 * DIA, agora);
  const doBairro = o => !b || compacto(o.bairro) === compacto(b.bairro);
  // Os bairros com mais registros recentes vêm primeiro; o resto da lista é a base de bairros da cidade.
  const contagem = new Map();
  for (const o of b ? [] : passadas) contagem.set(compacto(o.bairro), (contagem.get(compacto(o.bairro)) ?? 0) + 1);
  return {
    municipio: m.nome, slug: m.slug, bairro: b && { nome: b.bairro, slug: bairroSlug, ponto: [b.lat, b.lon] },
    energia: { ...leituraDaEnergia(m.nome),
      abertas: abertas.sort((x, y) => (y.consumidores ?? 0) - (x.consumidores ?? 0)).map(o => ({ id: o.id, bairro: o.bairro, slug: bairroPorSlug(m, slug(o.bairro)) && slug(o.bairro), consumidores: o.consumidores ?? 0,
        inicio: o.inicio, previsao: o.previsao, equipe: o.equipe, programada: o.programada || !emCurso(o) })) },
    agua: agua.filter(o => !b || atingeAgua(o, local.pontos, b.bairro)).map(({ municipio: _m, area: _a, ...o }) => o),
    aguaEm: aguaAtualizadaEm(m.nome), aguaRessalva: ressalvaDaAgua(m.nome),
    radar: radar.filter(doBairro),
    relatos24h: relatos.n,
    mes: { quantidade, mediaMs, maiorMs, monitoradoMs },
    bairros: b ? [] : m.bairros.map(x => ({ nome: x.bairro, slug: slug(x.bairro), registros: contagem.get(compacto(x.bairro)) ?? 0 }))
      .sort((x, y) => y.registros - x.registros || x.nome.localeCompare(y.nome)),
  };
}

/* --------------------------------- Ranking -------------------------------- */

const POPULACAO = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "populacao_2022.json"), "utf8"));
/** Sem isto, a posição refletiria a falta de leitura, não a qualidade do serviço. */
const MINIMO = { dias: 7, cobertura: 0.8 };

async function montarRanking(dias) {
  const ate = Date.now();
  const de = ate - dias * DIA;
  const monitorado = await periodosMonitorados("energia", null, de, ate);
  const monitoradoMs = soma(monitorado);
  const base = { dias, monitoradoMs, exigidoMs: Math.max(MINIMO.dias * DIA * 0.98, dias * DIA * MINIMO.cobertura) };
  if (monitoradoMs < base.exigidoMs) return { ...base, disponivel: false, cidades: [] };
  const linhas = await consulta(`
    select municipio, count(distinct codigo) as interrupcoes, count(distinct codigo) filter (where programada) as programadas,
      sum(coalesce(consumidores_max, 0) * greatest(0, extract(epoch from least(coalesce(fim, vista_ultima), $2) - greatest(inicio, $1)))) / 3600 as horas
    from ocorrencias where servico = 'energia' and inicio < $2 and coalesce(fim, vista_ultima) > $1 and inicio <= now() group by municipio`,
  [new Date(Math.max(de, monitorado[0][0])), new Date(ate)]);
  const por = new Map(linhas.map(l => [l.municipio, l]));
  // Onde a Copel atende poucos, a posição mostraria a falta de dados, e não a qualidade do serviço.
  const cidades = MUNICIPIOS.filter(m => !distribuidora(m.nome)).map(m => {
    const l = por.get(m.nome);
    const horas = Number(l?.horas ?? 0);
    return { nome: m.nome, slug: m.slug, populacao: POPULACAO[m.nome], interrupcoes: l?.interrupcoes ?? 0, programadas: l?.programadas ?? 0,
      horas: Math.round(horas), indice: Math.round((horas / POPULACAO[m.nome]) * 10000) / 10 };
  });
  return { ...base, disponivel: true, cidades: cidades.sort((a, b) => b.indice - a.indice || a.nome.localeCompare(b.nome)) };
}
const rankings = Object.fromEntries([7, 30, 90].map(d => [d, memorizar(10 * 60000, () => montarRanking(d))]));
export const ranking = dias => (rankings[dias] ?? rankings[7])();

/* -------------------------------- Buscadores ------------------------------ */

const SERVICOS = { energia: "energia", agua: "água", internet: "internet" };
const FIXAS = {
  "/": ["CaiuAI — Energia e água no Paraná", "Consulte se caiu a luz ou a água na sua rua em qualquer município do Paraná e receba avisos. Dados públicos da Copel, da Cocel e da Sanepar."],
  "/mapa": ["Mapa de falta de energia no Paraná agora | CaiuAI", "Veja no mapa as interrupções de energia e de água no Paraná, com consumidores afetados e previsão de retorno."],
  "/ranking": ["Ranking de interrupções de energia por município | CaiuAI", "Compare as interrupções de energia dos municípios do Paraná, com metodologia aberta e só com o período realmente acompanhado."],
  "/privacidade": ["Política de privacidade | CaiuAI", "Quais dados o CaiuAI guarda, por quanto tempo e como baixar ou apagar."],
  "/termos": ["Termos de uso | CaiuAI", "Condições de uso do CaiuAI, serviço independente da Copel e da Sanepar."],
};

function textoDaCidade(d, servico) {
  const onde = d.bairro ? `${titulo(d.bairro.nome)}, ${d.municipio}` : d.municipio;
  const agora = d.energia.abertas.filter(o => !o.programada);
  const consumidores = agora.reduce((t, o) => t + o.consumidores, 0);
  const { empresa } = d.energia;
  const fonte = empresa?.lida ? empresa.nome : "Copel";
  const registra = agora.length ? `A ${fonte} registra ${contar(agora.length, "interrupção", "interrupções")} de energia em ${onde}, com ${contar(consumidores, "consumidor afetado", "consumidores afetados")}.` : "";
  const energia = empresa && !empresa.lida
    ? `Em ${d.municipio}, a maioria recebe energia da ${empresa.nome}, que ainda não lemos: situação sem dados. Atendimento: ${empresa.telefone}. ${registra}`.trim()
    : !d.energia.ok ? `A ${fonte} ainda não respondeu: situação da energia sem dados.`
      : `${registra || `A ${fonte} não registra interrupção de energia em ${onde}.`} Leitura de ${formatarQuando(d.energia.atualizadoEm)}.${d.energia.ressalva ? ` ${d.energia.ressalva}` : ""}`;
  const semAgua = d.agua.filter(emCurso);
  const previstas = d.agua.length - semAgua.length;
  const agua = d.aguaRessalva && !d.agua.length ? `${d.aguaRessalva} Situação sem dados.`
    : !d.aguaEm ? `A água de ${d.municipio} ainda não foi lida: situação sem dados.`
    : `A Sanepar ${semAgua.length ? `registra ${contar(semAgua.length, "interrupção", "interrupções")}` : "não registra interrupção"} de água em ${onde}${previstas ? `, e há ${contar(previstas, "programada", "programadas")}` : ""}. Leitura de ${formatarQuando(d.aguaEm)}. Não vale para quem recebe água de serviço municipal.`;
  const internet = d.radar.some(r => r.servico === "internet") ? `Vários moradores de ${onde} relatam falha de internet.` : `Sem concentração de relatos de falha de internet em ${onde}.`;
  const nomes = { energia: `Falta de energia em ${onde}`, agua: `Falta de água em ${onde}`, internet: `Internet fora do ar em ${onde}` };
  return {
    onde, h1: servico ? nomes[servico] : `Falta de energia e água em ${onde}`,
    descricao: servico ? `${nomes[servico]}, Paraná: situação agora, histórico e avisos.` : `Situação da energia e da água em ${onde}, Paraná, agora: interrupções, previsão de retorno e avisos.`,
    paragrafos: servico ? [{ energia, agua, internet }[servico]] : [energia, agua, internet],
  };
}

/** Arquivos que o navegador só descobriria depois de baixar o principal. */
function adiantar(pacotes, modulo) {
  const partes = [modulo, ...pacotes[modulo].imports ?? []].map(n => pacotes[n]).filter(p => !p.isEntry);
  return [...partes.map(p => `<link rel="modulepreload" crossorigin href="/${p.file}" />`),
    ...new Set(partes.flatMap(p => p.css ?? []).map(c => `<link rel="preload" as="style" crossorigin href="/${c}" />`))];
}

const base = memorizar(Infinity, async () => {
  const html = await lerDist("index.html");
  const pacotes = JSON.parse(await lerDist("pacotes.json"));
  const adiantados = {
    "/": ['<link rel="preload" as="image" href="/malha.svg" />'],
    "/mapa": adiantar(pacotes, "src/paginas/MapaEstado.tsx"),
    "/ranking": adiantar(pacotes, "src/paginas/Ranking.tsx"),
  };
  const [, script] = /<script>([\s\S]*?)<\/script>/.exec(html);
  const { createHash } = await import("node:crypto");
  // O Cloudflare acrescenta o próprio script de métricas às páginas servidas pelo túnel.
  return { html, adiantados, csp: ["default-src 'self'", `script-src 'self' https://static.cloudflareinsights.com 'sha256-${createHash("sha256").update(script).digest("base64")}'`, "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://tile.openstreetmap.org", "connect-src 'self' https://cloudflareinsights.com", "font-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'"].join("; ") };
});

/** Página do aplicativo com título, descrição e texto próprios de cada endereço. */
export async function servirPagina(req, res, rota) {
  const caminho = rota.replace(/\/+$/, "") || "/";
  const partes = caminho.slice(1).split("/");
  const servico = Object.hasOwn(SERVICOS, partes[0]) ? partes.shift() : null;
  let pagina = null;
  let dados = [];
  if (FIXAS[caminho]) pagina = { h1: FIXAS[caminho][0].split(" | ")[0], titulo: FIXAS[caminho][0], descricao: FIXAS[caminho][1], paragrafos: [FIXAS[caminho][1]], indexar: true };
  else if (caminho === "/admin") pagina = { h1: "Administração", titulo: "Administração | CaiuAI", descricao: "", paragrafos: [], indexar: false };
  else if (partes.length <= (servico ? 1 : 2) && partes.every(p => /^[a-z0-9-]{1,80}$/.test(p))) {
    const d = await dadosDaCidade(partes[0], partes[1]);
    if (d) {
      const t = textoDaCidade(d, servico);
      pagina = { ...t, titulo: `${t.h1} agora | CaiuAI`,
        // Bairro sem nenhum registro não tem conteúdo próprio para mostrar em buscas.
        indexar: !d.bairro || d.mes.quantidade > 0 || d.energia.abertas.length > 0,
        links: d.bairro ? [[`/${d.slug}`, `Todos os bairros de ${d.municipio}`]] : d.bairros.filter(b => b.registros).slice(0, 40).map(b => [`/${d.slug}/${b.slug}`, titulo(b.nome)]) };
      const trilha = [["CaiuAI", "/"], [d.municipio, `/${d.slug}`], ...(d.bairro ? [[titulo(d.bairro.nome), caminho]] : [])];
      dados = [{ "@context": "https://schema.org", "@type": "BreadcrumbList",
        itemListElement: trilha.map(([name, url], i) => ({ "@type": "ListItem", position: i + 1, name, item: publicUrl() + url })) }];
    }
  }
  const status = pagina ? 200 : 404;
  pagina ??= { h1: "Página não encontrada", titulo: "Página não encontrada | CaiuAI", descricao: "", paragrafos: ["Confira o endereço ou volte para a consulta."], indexar: false };
  if (caminho === "/") dados = [{ "@context": "https://schema.org", "@type": "WebSite", name: "CaiuAI", url: `${publicUrl()}/`, inLanguage: "pt-BR", description: pagina.descricao }];
  const url = publicUrl() + caminho;
  const e = escapar;
  const { html, csp, adiantados } = await base();
  const cabeca = [
    ...adiantados[caminho] ?? [],
    pagina.indexar ? `<link rel="canonical" href="${e(url)}" />` : '<meta name="robots" content="noindex" />',
    ...[["og:type", "website"], ["og:site_name", "CaiuAI"], ["og:locale", "pt_BR"], ["og:title", pagina.titulo], ["og:description", pagina.descricao], ["og:url", url],
      ["og:image", `${publicUrl()}/og.jpg`], ["og:image:width", "1200"], ["og:image:height", "630"]].map(([p, v]) => `<meta property="${p}" content="${e(v)}" />`),
    '<meta name="twitter:card" content="summary_large_image" />',
    ...dados.map(d => `<script type="application/ld+json">${JSON.stringify(d).replace(/</g, "\\u003c")}</script>`),
  ].join("\n    ");
  const corpo = `<div style="max-width:72rem;margin:auto;padding:2rem 1.25rem"><h1>${e(pagina.h1)}</h1>${pagina.paragrafos.map(p => `<p>${e(p)}</p>`).join("")}${
    (pagina.links ?? []).map(([href, nome]) => `<a href="${e(href)}">${e(nome)}</a>`).join(" · ")}</div>`;
  const pronta = html.replace(/<title>[\s\S]*?<\/title>\s*<meta name="description"[^>]*>/, () => `<title>${e(pagina.titulo)}</title>\n    <meta name="description" content="${e(pagina.descricao)}" />`)
    .replace("<!--pagina-->", () => cabeca).replace("<!--conteudo-->", () => corpo);
  const etag = `W/"${hash(pronta).slice(0, 24)}"`;
  const cabecalhos = { "Cache-Control": "no-cache", ETag: etag, "Content-Security-Policy": noTunel() ? `${csp}; upgrade-insecure-requests` : csp,
    "Permissions-Policy": "geolocation=(self), camera=(), microphone=(), payment=()" };
  if (status === 200 && req.headers["if-none-match"] === etag) {
    res.writeHead(304, cabecalhos);
    return res.end();
  }
  return responder(req, res, status, "text/html; charset=utf-8", pronta, cabecalhos);
}

export const robots = () => `User-agent: *\nDisallow: /api/\nDisallow: /admin\n\nSitemap: ${publicUrl()}/sitemap.xml\n`;

export const mapaDoSite = memorizar(3600000, async () => {
  const comHistorico = await consulta("select distinct municipio, bairro from ocorrencias where servico = 'energia' and inicio > now() - interval '30 days'");
  const bairros = comHistorico.flatMap(({ municipio, bairro }) => {
    const m = MUNICIPIOS.find(x => x.nome === municipio);
    const s = slug(bairro);
    return m && bairroPorSlug(m, s) ? [`/${m.slug}/${s}`] : [];
  });
  const rotas = [...Object.keys(FIXAS), ...MUNICIPIOS.flatMap(m => [`/${m.slug}`, ...Object.keys(SERVICOS).map(s => `/${s}/${m.slug}`)]), ...new Set(bairros)];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rotas.map(r => `<url><loc>${publicUrl()}${r}</loc></url>`).join("\n")}\n</urlset>\n`;
});
