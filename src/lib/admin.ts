const CHAVE = "admin";

/** Só diz se vale a pena perguntar ao servidor. Quem decide o acesso é a sessão. */
export function jaEntrouNoAdmin() {
  try { return localStorage.getItem(CHAVE) === "1"; } catch { return false; }
}
export function marcarAdmin(entrou: boolean) {
  try { if (entrou) localStorage.setItem(CHAVE, "1"); else localStorage.removeItem(CHAVE); } catch { /* sem armazenamento */ }
}
