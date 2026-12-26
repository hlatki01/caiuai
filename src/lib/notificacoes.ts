import { consultarSituacao, type Situacao } from "./api";
import { selecaoDeLocal, type LocalSalvo } from "./locais";

export type EstadoPermissao = "indisponivel" | "pendente" | "negado" | "concedida";

const CHAVE_ATIVADOS = "avisos-locais-ativos";
const CHAVE_ESTADO = "avisos-estado";

export function suportaNotificacoes(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export function estadoPermissao(): EstadoPermissao {
  if (!suportaNotificacoes()) return "indisponivel";
  const permissao = Notification.permission;
  if (permissao === "granted") return "concedida";
  if (permissao === "denied") return "negado";
  return "pendente";
}

export async function pedirPermissao(): Promise<EstadoPermissao> {
  if (!suportaNotificacoes()) return "indisponivel";
  let permissao = Notification.permission;
  if (permissao === "default") {
    try {
      permissao = await Notification.requestPermission();
    } catch {
      return estadoPermissao();
    }
  }
  return permissao === "granted" ? "concedida" : permissao === "denied" ? "negado" : "pendente";
}

export function lerAtivados(): string[] {
  try {
    const dados = JSON.parse(localStorage.getItem(CHAVE_ATIVADOS) || "[]");
    return Array.isArray(dados) ? dados.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function gravarAtivados(ids: string[]) {
  try {
    localStorage.setItem(CHAVE_ATIVADOS, JSON.stringify(ids));
  } catch {
    // armazenamento indisponível
  }
}

function assinaturaAlerta(s: Situacao): string {
  const partes: string[] = [];
  if (s.energia.ok) {
    for (const i of s.energia.interrupcoes) {
      if (i.afeta) partes.push(`energia|${i.id}|${i.bairro}`);
    }
  }
  if (s.agua.ok) {
    for (const p of s.agua.paradas) {
      if (p.situacao !== 4) partes.push(`agua|${p.situacao}|${p.motivo ?? ""}|${p.inicio ?? ""}`);
    }
  }
  return partes.sort().join(";");
}

function resumoAlerta(s: Situacao): string | null {
  const partes: string[] = [];
  if (s.energia.ok) {
    const afetando = s.energia.interrupcoes.filter((i) => i.afeta);
    if (afetando.length) {
      const programada = afetando.every((i) => i.programada);
      partes.push(programada ? "Desligamento de energia programado" : "Falha de energia elétrica");
    }
  }
  if (s.agua.ok && s.agua.paradas.length) {
    const paradas = s.agua.paradas;
    if (paradas.some((p) => p.situacao === 2)) partes.push("Falha no abastecimento de água");
    else if (paradas.every((p) => p.situacao === 1))
      partes.push("Manutenção programada no abastecimento de água");
    else partes.push("Abastecimento de água em normalização");
  }
  return partes.length ? partes.join(" e ") : null;
}

function lerEstado(): Record<string, string> {
  try {
    const dados = JSON.parse(localStorage.getItem(CHAVE_ESTADO) || "{}");
    return dados && typeof dados === "object" ? dados : {};
  } catch {
    return {};
  }
}

function gravarEstado(estado: Record<string, string>) {
  try {
    localStorage.setItem(CHAVE_ESTADO, JSON.stringify(estado));
  } catch {
    // armazenamento indisponível
  }
}

function notificar(local: LocalSalvo, texto: string) {
  if (!suportaNotificacoes() || Notification.permission !== "granted") return;
  const n = new Notification("caiuai", {
    body: `${local.rua}, ${local.municipio}: ${texto}.`,
    tag: `local-${local.id}`,
  });
  n.onclick = () => {
    window.focus();
    n.close();
  };
}

/** Confere os locais com aviso ligado e notifica quando aparece uma nova falha neles. */
export async function verificarLocais(locais: LocalSalvo[]): Promise<void> {
  if (!locais.length || !suportaNotificacoes() || Notification.permission !== "granted") return;
  const anterior = lerEstado();
  const atual: Record<string, string> = {};

  const resultados = await Promise.allSettled(locais.map((l) => consultarSituacao(selecaoDeLocal(l))));
  resultados.forEach((r, i) => {
    const local = locais[i];
    if (!lerAtivados().includes(local.id)) return;
    if (r.status !== "fulfilled" || r.value.foraDeCobertura) return;
    const situacao = r.value;
    if (!situacao.energia.ok || situacao.energia.erro || !situacao.agua.ok || situacao.agua.erro) return;
    const assinatura = assinaturaAlerta(situacao);
    atual[local.id] = assinatura;
    const mudou = anterior[local.id] !== assinatura;
    if (!assinatura || !mudou) return;
    const resumo = resumoAlerta(situacao);
    if (resumo) notificar(local, resumo);
  });

  // Mantém locais que falharam nesta rodada, para não repetir o aviso depois.
  const estadoFinal: Record<string, string> = { ...anterior, ...atual };
  for (const l of locais) if (!(l.id in estadoFinal)) estadoFinal[l.id] = "";
  gravarEstado(estadoFinal);
}
