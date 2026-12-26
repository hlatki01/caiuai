import { useSyncExternalStore } from "react";

export type Rota =
  | { pagina: "inicio" | "mapa" | "ranking" | "privacidade" | "termos" | "admin" }
  | { pagina: "local"; servico?: "energia" | "agua" | "internet"; cidade: string; bairro?: string };

const FIXAS = ["mapa", "ranking", "privacidade", "termos", "admin"] as const;
const SERVICOS = ["energia", "agua", "internet"] as const;

/** "/energia/irati" e "/irati/centro" são páginas públicas de cidade e bairro. */
export function lerRota(caminho: string): Rota {
  const partes = caminho.split("/").filter(Boolean);
  if (!partes.length) return { pagina: "inicio" };
  const fixa = FIXAS.find(f => f === partes[0]);
  if (fixa) return { pagina: fixa };
  const servico = SERVICOS.find(s => s === partes[0]);
  if (servico && partes[1]) return { pagina: "local", servico, cidade: partes[1] };
  return { pagina: "local", cidade: partes[0], bairro: partes[1] };
}

function assinar(avisar: () => void) {
  window.addEventListener("popstate", avisar);
  return () => window.removeEventListener("popstate", avisar);
}

/** Caminho e busca da página atual. */
export const useEndereco = () => useSyncExternalStore(assinar, () => location.pathname + location.search);

/** Troca de página sem recarregar. */
export function ir(destino: string) {
  history.pushState(null, "", destino);
  dispatchEvent(new PopStateEvent("popstate"));
  const ancora = destino.split("#")[1];
  if (ancora) requestAnimationFrame(() => document.getElementById(ancora)?.scrollIntoView());
  else window.scrollTo({ top: 0, behavior: "instant" });
}

/** Para `onClick` de links internos: mantém Ctrl+clique e afins com o comportamento do navegador. */
export function aoNavegar(e: React.MouseEvent<HTMLAnchorElement>) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  ir(e.currentTarget.getAttribute("href")!);
}

/** "São José dos Pinhais" -> "sao-jose-dos-pinhais", igual ao servidor. */
export const slugDe = (nome: string) => nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
