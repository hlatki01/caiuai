// A versão e a lista de arquivos são preenchidas no build (vite.config.ts).
const VERSAO = "__VERSAO__";
const ARQUIVOS = [/*__ARQUIVOS__*/];
const APP = `app-${VERSAO}`;
const DADOS = "dados";
// Só leituras públicas. Avisos, conta, confirmações e administração nunca são guardados.
const GUARDAR = ["/api/situacao", "/api/painel", "/api/mapa-estado", "/api/historico", "/api/cidade", "/api/ranking"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(APP).then(c => c.addAll(["/", "/logo.svg", "/manifest.webmanifest", ...ARQUIVOS])));
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const nome of await caches.keys()) if (nome !== APP && nome !== DADOS) await caches.delete(nome);
    await self.clients.claim();
  })());
});

self.addEventListener("message", e => {
  if (e.data === "atualizar") self.skipWaiting();
  if (e.data === "apagar-dados") e.waitUntil(caches.delete(DADOS));
});

async function daRede(req) {
  const resposta = await fetch(req);
  if (resposta.ok) {
    const cabecalhos = new Headers(resposta.headers);
    cabecalhos.set("X-Guardado-Em", new Date().toISOString());
    const cache = await caches.open(DADOS);
    await cache.put(req, new Response(await resposta.clone().blob(), { headers: cabecalhos }));
    const chaves = await cache.keys();
    if (chaves.length > 60) await cache.delete(chaves[0]);
  }
  return resposta;
}

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  if (e.request.mode === "navigate") {
    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/admin")) return;
    e.respondWith(fetch(e.request).catch(async () => (await caches.match("/", { cacheName: APP })) ?? Response.error()));
  } else if (GUARDAR.includes(url.pathname)) {
    e.respondWith(daRede(e.request).catch(async () => {
      const salva = await caches.match(e.request, { cacheName: DADOS });
      if (!salva) return Response.error();
      const cabecalhos = new Headers(salva.headers);
      cabecalhos.set("X-Sem-Conexao", "1");
      // Repassar o fluxo direto às vezes nunca termina no Firefox.
      return new Response(await salva.blob(), { headers: cabecalhos });
    }));
  } else if (!url.pathname.startsWith("/api/")) {
    e.respondWith(caches.match(e.request, { cacheName: APP }).then(r => r ?? fetch(e.request)));
  }
});

const enviar = (rota, dados) => fetch(rota, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(dados) });

self.addEventListener("push", e => {
  const d = e.data?.json() ?? {};
  e.waitUntil(Promise.all([
    self.registration.showNotification(d.titulo ?? "CaiuAI", {
      body: d.corpo, icon: "/icones/192.png", badge: "/icones/selo.png", tag: d.codigo, data: { url: d.url ?? "/" }, lang: "pt-BR",
    }),
    d.codigo ? enviar("/api/push/recebido", { codigo: d.codigo }).catch(() => {}) : null,
    self.clients.matchAll().then(abas => abas.forEach(a => a.postMessage("aviso-novo"))),
  ]));
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  const destino = new URL(e.notification.data.url, location.origin);
  // O endereço vem do nosso servidor, mas só abrimos páginas deste site.
  const url = destino.origin === location.origin ? destino.href : location.origin;
  e.waitUntil((async () => {
    const [aba] = await self.clients.matchAll({ type: "window" });
    if (!aba) return self.clients.openWindow(url);
    await aba.focus();
    return aba.navigate(url);
  })());
});

self.addEventListener("pushsubscriptionchange", e => {
  e.waitUntil((async () => {
    const chave = e.oldSubscription?.options.applicationServerKey;
    const nova = e.newSubscription ?? (chave && await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chave }));
    if (nova && e.oldSubscription) await enviar("/api/push/renovar", { antiga: e.oldSubscription.endpoint, nova });
  })());
});
