const TZ = "America/Sao_Paulo";

const fmtDiaMes = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit" });
const fmtHoraMin = new Intl.DateTimeFormat("pt-BR", {
  timeZone: TZ,
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function fmtHoraIso(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${fmtDiaMes.format(d)} às ${fmtHoraMin.format(d)}`;
}

export function fmtHoraCurta(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return fmtHoraMin.format(d);
}

export function fmtNumero(n: number): string {
  return new Intl.NumberFormat("pt-BR").format(n);
}

/** contar(2, "relato", "relatos") -> "2 relatos" */
export const contar = (n: number, um: string, varios: string) => `${fmtNumero(n)} ${n === 1 ? um : varios}`;

export function fmtDistancia(m: number | null | undefined): string {
  if (m == null || !Number.isFinite(m)) return "";
  if (m < 1000) return `${Math.round(m)} m`;
  return `${(m / 1000).toFixed(1).replace(".", ",")} km`;
}

export function fmtPopulacao(n: number | null | undefined): string | null {
  if (!n) return null;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(".", ",")} mi de hab.`;
  if (n >= 1000) return `${(n / 1000).toFixed(0)} mil hab.`;
  return `${n} hab.`;
}

/** "LOT JOAO PAULO II" -> "Lot Joao Paulo II" */
export function tituloBairro(b: string | null | undefined): string {
  if (!b) return "";
  return String(b)
    .toLowerCase()
    .replace(/(^|[\s\-/])([a-zà-ú])/g, (_m, p1: string, p2: string) => p1 + p2.toUpperCase());
}

/** "EVENTOS CLIMATICOS DIVERSOS (EMERGENCIAL)" -> "Eventos climaticos diversos (emergencial)" */
export function motivoLegivel(txt: string | null | undefined): string | null {
  if (!txt) return null;
  const s = String(txt).trim();
  return s.charAt(0) + s.slice(1).toLowerCase();
}

export function fmtDuracao(ms: number): string {
  const min = Math.max(0, Math.round(ms / 60000));
  if (min < 1) return "menos de 1 min";
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h < 24) return m ? `${h} h ${m} min` : `${h} h`;
  const d = Math.floor(h / 24);
  const hr = h % 24;
  return hr ? `${d} d ${hr} h` : `${d} d`;
}

export function fmtDecorrido(iso: string): string {
  const inicio = new Date(iso).getTime();
  if (Number.isNaN(inicio)) return "";
  return fmtDuracao(Date.now() - inicio);
}
