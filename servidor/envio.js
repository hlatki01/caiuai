// Entrega de mensagens. Quem decide se e quando enviar é avisos.js.
import * as webpush from "web-push";
import { evolution, transporteSMTP } from "../provedores.js";
import { consulta, uma } from "./banco.js";
import { escapar, registrar } from "./util.js";

export function publicUrl() {
  return (process.env.PUBLIC_URL || `http://127.0.0.1:${Number(process.env.PORT) || 3000}`).replace(/\/+$/, "");
}
export const emailConfigurado = () => !!(process.env.RESEND_API_KEY ||
  (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS && process.env.EMAIL_FROM));
export const whatsappConfigurado = () =>
  !!(process.env.EVOLUTION_API_URL && process.env.EVOLUTION_API_KEY && process.env.EVOLUTION_INSTANCE);

/* --------------------------------- E-mail --------------------------------- */

/**
 * `vigente` é conferido depois de preparar o SMTP, que pode demorar: o aviso pode ter sido
 * pausado ou excluído nesse meio-tempo. Devolve false quando o envio deixou de fazer sentido.
 */
export async function enviarEmail(para, assunto, texto, html, vigente) {
  const transporte = !process.env.RESEND_API_KEY && process.env.SMTP_HOST ? await transporteSMTP() : null;
  if (!await vigente()) return false;
  const remetente = process.env.EMAIL_FROM || "caiuai <onboarding@resend.dev>";
  if (process.env.RESEND_API_KEY) {
    const resp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: remetente, to: [para], subject: assunto, text: texto, html }),
      signal: AbortSignal.timeout(15000),
    });
    if (!resp.ok) throw new Error(`Resend HTTP ${resp.status}`);
    return true;
  }
  if (!transporte) throw new Error("e-mail não configurado no servidor");
  await transporte.sendMail({ from: remetente, to: para, subject: assunto, text: texto, html });
  return true;
}

/** Modelo único de e-mail. `local` aparece em destaque; `rodape` já deve vir como HTML seguro. */
export function modeloEmail({ titulo, local, linhas, botao, link, rodape = "" }) {
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#f5f7fb;font-family:Inter,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#f5f7fb"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;background:#fff;border:1px solid #dce3ed;border-radius:20px;text-align:left">
<tr><td bgcolor="#0d1a32" style="padding:26px 24px;border-radius:20px 20px 0 0;color:#fff;background-image:linear-gradient(105deg,#0d1a32,#102c54)">
<b style="font-size:22px;letter-spacing:-1px">caiu<span style="color:#74c2ff">ai</span></b>
<h1 style="margin:20px 0 0;font-size:25px;line-height:1.25;letter-spacing:-.6px">${escapar(titulo)}</h1></td></tr>
<tr><td style="padding:24px;color:#495970;font-size:15px;line-height:1.55;overflow-wrap:anywhere">
${local ? `<div style="padding:14px 16px;background:#f5f8fc;border:1px solid #dce3ed;border-radius:12px;margin-bottom:20px">
<strong style="font-size:17px;color:#101b30">${escapar(local.nome)}</strong><br>${escapar(local.municipio)} · PR</div>` : ""}
${linhas.map(l => `<p style="margin:0 0 16px">${escapar(l)}</p>`).join("")}
<a href="${escapar(link)}" style="display:block;background:#155dfc;color:#fff;text-decoration:none;text-align:center;padding:13px;border-radius:10px;font-weight:bold">${escapar(botao)}</a>
${rodape}</td></tr></table></td></tr></table></body></html>`;
}

/* -------------------------------- WhatsApp -------------------------------- */

export async function enviarWhatsapp(numero, texto) {
  if (!whatsappConfigurado()) throw new Error("WhatsApp indisponível");
  await evolution("message/sendText", { number: numero, text: texto, delay: 1200, linkPreview: false });
}

/* --------------------------------- Web Push ------------------------------- */

// O endereço vem do navegador: só aceitamos os serviços de push conhecidos.
const SERVICOS_PUSH = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;
export function endpointValido(endpoint) {
  try {
    const url = new URL(endpoint);
    return url.protocol === "https:" && !url.port && SERVICOS_PUSH.test(url.hostname) && endpoint.length <= 1000;
  } catch {
    return false;
  }
}

/** Par VAPID criado na primeira execução e guardado no banco. Trocar o par invalida todas as assinaturas. */
export async function chavesVapid() {
  const salvo = await uma("select valor from configuracoes where chave = 'vapid'");
  if (salvo) return salvo.valor;
  await consulta("insert into configuracoes (chave, valor) values ('vapid', $1) on conflict do nothing", [webpush.generateVAPIDKeys()]);
  return (await uma("select valor from configuracoes where chave = 'vapid'")).valor;
}

/** Devolve false se a assinatura não existe mais no navegador. */
export async function enviarPush(assinatura, dados) {
  const { publicKey, privateKey } = await chavesVapid();
  const url = publicUrl();
  const pedido = webpush.generateRequestDetails(
    { endpoint: assinatura.endpoint, keys: { p256dh: assinatura.p256dh, auth: assinatura.auth } },
    JSON.stringify(dados),
    { TTL: 6 * 3600, urgency: "high",
      vapidDetails: { subject: url.startsWith("https:") ? url : "https://caiuai.guilhermeh.me", publicKey, privateKey } },
  );
  const resp = await fetch(pedido.endpoint, {
    method: "POST", headers: pedido.headers, body: pedido.body, signal: AbortSignal.timeout(15000), redirect: "error",
  });
  if (!resp.ok) registrar("aviso", "push_recusado", { status: resp.status, servico: new URL(pedido.endpoint).hostname, resposta: (await resp.text()).slice(0, 200) });
  if (resp.status === 404 || resp.status === 410) return false;
  if (!resp.ok) throw new Error(`Push HTTP ${resp.status}`);
  return true;
}
