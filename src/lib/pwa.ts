import { useSyncExternalStore } from "react";
import { postJson } from "./api";

/* --------------------------- Service worker ---------------------------- */

const temSW = "serviceWorker" in navigator && window.isSecureContext;
let esperando: ServiceWorker | null = null;
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach(f => f());
const assinar = (f: () => void) => {
  ouvintes.add(f);
  return () => void ouvintes.delete(f);
};

export function iniciarPWA() {
  addEventListener("beforeinstallprompt", e => {
    e.preventDefault();
    convite = e as ConviteDeInstalacao;
    avisar();
  });
  addEventListener("appinstalled", () => { convite = null; avisar(); });
  if (!temSW || import.meta.env.DEV) return;
  const jaControlada = !!navigator.serviceWorker.controller;
  void navigator.serviceWorker.register("/sw.js").then(reg => {
    const verificar = (sw: ServiceWorker | null) => sw?.addEventListener("statechange", () => {
      if (sw.state === "installed" && navigator.serviceWorker.controller) { esperando = sw; avisar(); }
    });
    if (reg.waiting && jaControlada) { esperando = reg.waiting; avisar(); }
    verificar(reg.installing);
    reg.addEventListener("updatefound", () => verificar(reg.installing));
    // Aplicativo instalado pode ficar dias aberto.
    setInterval(() => void reg.update().catch(() => {}), 3600000);
  }).catch(() => {});
  let recarregando = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!jaControlada || recarregando) return;
    recarregando = true;
    location.reload();
  });
}

export const useVersaoNova = () => useSyncExternalStore(assinar, () => esperando !== null);
export const atualizarVersao = () => esperando?.postMessage("atualizar");
export const apagarDadosOffline = () => navigator.serviceWorker?.controller?.postMessage("apagar-dados");

/* ----------------------------- Instalação ------------------------------- */

type ConviteDeInstalacao = Event & { prompt(): Promise<void> };
let convite: ConviteDeInstalacao | null = null;
export const usePodeInstalar = () => useSyncExternalStore(assinar, () => convite !== null);
export async function instalar() {
  await convite?.prompt();
  convite = null;
  avisar();
}
export const instalado = () => matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
export const ehIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Mac") && navigator.maxTouchPoints > 1);

/* ------------------------------- Web Push ------------------------------- */

export const suportaPush = () => temSW && "PushManager" in window && !import.meta.env.DEV;

/** Assina este navegador. Devolve nulo se ele não conseguir, e aí valem os avisos com a página aberta. */
export async function assinaturaPush(chave: string): Promise<PushSubscriptionJSON | null> {
  if (!suportaPush()) return null;
  try {
    const reg = await Promise.race([navigator.serviceWorker.ready, new Promise<never>((_, falhou) => setTimeout(falhou, 5000))]);
    const atual = await reg.pushManager.getSubscription();
    return (atual ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chave })).toJSON();
  } catch {
    return null;
  }
}
export async function cancelarPush() {
  const reg = await navigator.serviceWorker?.getRegistration();
  await (await reg?.pushManager?.getSubscription())?.unsubscribe();
}

/* ------------------------------ Dados pessoais --------------------------- */

export const exportarDados = (dispositivo: string) => postJson<unknown>("/api/meus-dados/exportar", { dispositivo });
export const excluirDados = (dispositivo: string) => postJson<{ ok: true }>("/api/meus-dados/excluir", { dispositivo });
