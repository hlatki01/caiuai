const CHAVE = "dispositivo";

/** Identificador aleatório deste navegador, usado para lembrar os votos e relatos do usuário. */
export function getDispositivo(): string {
  try {
    const salvo = localStorage.getItem(CHAVE);
    if (salvo) return salvo;
    const novo =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `d-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    localStorage.setItem(CHAVE, novo);
    return novo;
  } catch {
    return "anon";
  }
}
