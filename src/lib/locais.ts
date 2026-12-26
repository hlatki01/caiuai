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
  apelido?: string;
  icone?: Icone;
  favorito?: boolean;
};

export const ICONES = { casa: "Casa", trabalho: "Trabalho", empresa: "Empresa", familia: "Família", escola: "Escola", local: "Outro" } as const;
export type Icone = keyof typeof ICONES;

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

/** Link do site que abre direto a consulta. É o mesmo formato dos links das mensagens. */
export function enderecoDaSelecao(s: Selecao): string {
  const qs = new URLSearchParams({ municipio: s.municipio, rua: s.rua, tipo: s.tipo === "bairro" ? "bairro" : "rua" });
  if (s.bairro) qs.set("bairro", s.bairro);
  if (s.pontos?.length) qs.set("pts", s.pontos.map(p => p.join(",")).join(";"));
  return `/?${qs}`;
}

export function selecaoDoEndereco(busca: string): Selecao | null {
  const q = new URLSearchParams(busca);
  const municipio = q.get("municipio");
  const rua = q.get("rua");
  if (!municipio || !rua) return null;
  const pontos = (q.get("pts") ?? "").split(";").map(p => p.split(",").map(Number))
    .filter((p): p is [number, number] => p.length === 2 && p.every(n => Number.isFinite(n) && n !== 0)).slice(0, 20);
  return {
    municipio: municipio.slice(0, 80), rua: rua.slice(0, 120), tipo: q.get("tipo") === "bairro" ? "bairro" : "rua",
    bairro: q.get("bairro")?.slice(0, 80) || undefined, pontos: pontos.length ? pontos : undefined, texto: rua.slice(0, 120),
  };
}
