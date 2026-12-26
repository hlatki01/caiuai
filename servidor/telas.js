import { escapar } from "./util.js";

/** Páginas de confirmação e cancelamento abertas pelos links das mensagens. */
export function responderHtml(res, estado, sub) {
  const canal = sub?.canal === "email" ? "e-mail" : sub?.canal === "push" ? "notificação" : "WhatsApp";
  const telas = {
    confirmar: ["Confirmar avisos", `Receba por ${canal} avisos de falta de energia ou água e de retorno do serviço.`, "Confirmar avisos"],
    cancelar: ["Cancelar avisos?", `Você deixará de receber avisos por ${canal} para este local.`, "Cancelar avisos"],
    ativo: ["Avisos ativados", `Você receberá as atualizações deste local por ${canal}.`],
    cancelado: ["Avisos cancelados", `Os avisos por ${canal} foram desativados para este local.`],
    entrar: ["Entrar no CaiuAI", "Seus locais e avisos vão aparecer neste aparelho.", "Entrar"],
    invalido: ["Link inválido ou expirado", "Este link pode já ter sido usado. Para receber um novo, consulte o endereço no CaiuAI e solicite os avisos novamente."],
  };
  const [titulo, descricao, botao] = telas[estado];
  const icone = (path) => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
  const pino = icone("M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0");
  const seta = icone("M5 12h14m-6-6 6 6-6 6");
  const endereco = sub ? `<div class="local"><span>${pino}</span><div><small>${sub.tipo_local === "bairro" ? "Bairro" : "Local"}</small><strong>${escapar(sub.rua)}, ${escapar(sub.municipio)} · PR</strong></div></div>` : "";
  const acao = botao
    ? `<form method="post"><button type="submit">${botao} ${seta}</button></form>
       <a class="voltar" href="/">${estado === "cancelar" ? "Manter avisos" : "Voltar ao CaiuAI"}</a>`
    : `<a class="principal" href="/">${sub ? "Voltar ao CaiuAI" : "Consultar endereço"} ${seta}</a>`;
  const marca = '<a href="/#inicio" class="marca" aria-label="CaiuAI — início"><img src="/logo.svg" width="36" height="36" alt=""><b>caiu<span>ai</span></b></a>';
  const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>${titulo} · CaiuAI</title>
<link rel="icon" href="/logo.svg">
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;background:#f5f7fb;color:#101b30;font:15px/1.55 Inter,system-ui,sans-serif;--panel:white;--line:#dce3ed;--muted:#52627a;--blue:#155dfc}
header,footer{background:var(--panel)}
header{border-bottom:1px solid var(--line)}
.barra{max-width:1152px;margin:auto;display:flex;align-items:center;justify-content:space-between;padding:0 32px;gap:20px}
header .barra{min-height:64px;font-size:14px}
nav,.contatos{display:flex;gap:28px;color:var(--muted)}
.barra a{color:inherit}.barra a:hover{text-decoration:underline}
.barra .marca{display:inline-flex;align-items:center;gap:9px;font-size:20px;letter-spacing:-.9px;text-decoration:none}
.marca span{color:var(--blue)}
.barra .avisos{display:flex;gap:7px;align-items:center;border:1px solid var(--line);border-radius:8px;padding:6px 10px;font-size:13px}
footer{border-top:1px solid var(--line);font-size:12px}
footer .barra{flex-wrap:wrap;padding-block:22px}
footer .marca img{width:32px;height:32px}footer .barra .marca{font-size:15px}
footer .barra small{margin:4px 0 0;color:var(--muted)}
.contatos b{display:block;color:#101b30;font-size:14px}
main{flex:1;display:grid;place-items:center;grid-template-columns:minmax(0,1fr);padding:32px 16px}
article{width:min(100%,460px);overflow:hidden;border-radius:20px;background:var(--panel);box-shadow:0 16px 48px -18px #0d23452b,0 0 0 1px var(--line)}
h1{margin:0;background:linear-gradient(100deg,#0d1a32 15%,#102c54c9 60%,#102c5438),url(/malha.svg) center right/cover,#102c54;color:white;padding:32px 24px;text-align:center;font-size:clamp(23px,5vw,28px);line-height:1.2;letter-spacing:-.9px;font-weight:650}
article p{text-align:center}
section{padding:26px 30px 24px}
p{margin:0 0 22px;color:#495970}
.local{display:flex;align-items:center;gap:13px;padding:15px;background:#f5f8fc;border:1px solid #dce3ed;border-radius:12px;margin-bottom:24px;overflow-wrap:anywhere}
.local span{display:grid;place-items:center;flex:none;width:38px;height:38px;background:#e2edff;color:#165fee;border-radius:10px}
svg{width:18px;height:18px;flex:none}
small{color:#52627a;font-size:12px;display:block;margin-bottom:2px}
strong{font-weight:600;line-height:1.4;display:block}
a{text-decoration:none}
button,.principal{display:flex;align-items:center;justify-content:center;gap:10px;font:inherit;font-weight:600;color:white;background:#155dfc;border:0;width:100%;border-radius:10px;min-height:48px;cursor:pointer}
.cancelar button{background:#be123c}
button:hover,.principal:hover{filter:brightness(.91)}
.voltar{display:block;text-align:center;margin:16px auto 0;padding:3px;color:#465875;font-size:14px;font-weight:500}
.voltar:hover{text-decoration:underline}
:focus-visible{outline:3px solid #60a5fa;outline-offset:3px}
@media(max-width:767px){nav{display:none}.barra{padding-inline:20px}footer .barra{justify-content:center;text-align:center}section{padding:22px 20px}.local{padding:12px}.local span{width:32px;height:32px}}
@media(prefers-color-scheme:dark){
body{background:#0a101d;color:#f1f5f9;--panel:#111c2d;--line:#28364b;--muted:#b9c8db;--blue:#74c2ff}.contatos b{color:#f1f5f9}
.local{background:#19263b;border-color:#30415a}.local span{background:#20395f;color:#8bc2ff}
p,small,.voltar{color:#b9c8db}}
</style></head>
<body class="${estado}">
<header><div class="barra">${marca}
<nav aria-label="Navegação principal"><a href="/#inicio">Consulta</a><a href="/#mapas">Mapas</a><a href="#fontes">Fontes</a></nav>
<a class="avisos" href="/#notificacoes">${icone("M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4")} Meus avisos</a>
</div></header>
<main><article>
<h1>${titulo}</h1>
<section><p>${descricao}</p>${endereco}${acao}</section>
</article></main>
<footer id="fontes"><div class="barra">
<div>${marca}<small>Serviço independente · Paraná</small></div>
<small>Endereços e mapas<br>IBGE, Esri, ViaCEP e OpenStreetMap</small>
<div class="contatos">
<div><a href="https://cdn.copel.com/aneel-informacoes/index.html"><b>Copel ↗</b></a><a href="tel:08005100116">0800 51 00 116</a></div>
<div><a href="https://www.sanepar.com.br/esta-sem-agua"><b>Sanepar ↗</b></a><a href="tel:08002000115">0800 200 0115</a></div>
</div></div></footer></body></html>`;
  res.writeHead(estado === "invalido" ? 404 : 200, {
    // No POST do formulário, preserve a origem sem incluir caminho nem token no Referer.
    "Content-Type": "text/html; charset=utf-8", "Referrer-Policy": "strict-origin",
    "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    "Cache-Control": "no-store",
  });
  res.end(html);
}
