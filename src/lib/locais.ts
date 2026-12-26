import type { Selecao } from "./api";

export type LocalSalvo = {
  id: string;
  municipio: string;
  rua: string;
  bairro?: string;
  tipo?: "rua" | "bairro";
  texto?: string;
  magicKey?: string;
  pontos?: [number, number][];
};

export function rotuloLocal(l: { rua: string; tipo?: "rua" | "bairro" }): string {
  return l.tipo === "bairro" ? `Bairro ${l.rua}` : l.rua;
}

const CHAVE = "locais-salvos";

export function idLocal(municipio: string, rua: string) {
  return `${municipio}|${rua}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function lerLocais(): LocalSalvo[] {
  try {
    const dados = JSON.parse(localStorage.getItem(CHAVE) || "[]");
    if (!Array.isArray(dados)) return [];
    return dados.filter(
      (l): l is LocalSalvo =>
        l && typeof l.id === "string" && typeof l.municipio === "string" && typeof l.rua === "string",
    );
  } catch {
    return [];
  }
}

export function gravarLocais(locais: LocalSalvo[]) {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(locais));
  } catch {
    // armazenamento indisponível
  }
}

export function localDeSelecao(sel: Selecao): LocalSalvo {
  return {
    id: idLocal(sel.municipio, sel.rua),
    municipio: sel.municipio,
    rua: sel.rua,
    bairro: sel.bairro,
    tipo: sel.tipo,
    texto: sel.texto,
    magicKey: sel.magicKey,
    pontos: sel.pontos,
  };
}

export function selecaoDeLocal(l: LocalSalvo): Selecao {
  return {
    municipio: l.municipio,
    rua: l.rua,
    bairro: l.bairro,
    tipo: l.tipo,
    texto: l.texto,
    magicKey: l.magicKey,
    pontos: l.pontos,
  };
}
