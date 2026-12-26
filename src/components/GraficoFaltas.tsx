import { useState } from "react";
import { BarChart3 } from "lucide-react";
import type { GraficoFaltas as Grafico } from "@/lib/api";
import { cn } from "@/lib/utils";

type Periodo = "dia" | "mes" | "ano";
type FiltroServico = "agua" | "energia" | "tudo";

const PERIODOS: { valor: Periodo; rotulo: string; descricao: string }[] = [
  { valor: "dia", rotulo: "Dia", descricao: "últimos 14 dias" },
  { valor: "mes", rotulo: "Mês", descricao: "últimos 12 meses" },
  { valor: "ano", rotulo: "Ano", descricao: "últimos 5 anos" },
];

const SERVICOS: { valor: FiltroServico; rotulo: string }[] = [
  { valor: "agua", rotulo: "Água" },
  { valor: "energia", rotulo: "Energia" },
  { valor: "tudo", rotulo: "Tudo" },
];

const classeBotao =
  "cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60";
const classeAtivo = "bg-secondary text-foreground dark:bg-white/15 dark:text-white";
const classeInativo = "text-muted-foreground hover:text-foreground dark:hover:text-white";

export function GraficoFaltas({ grafico }: { grafico: Grafico }) {
  const [periodo, setPeriodo] = useState<Periodo>("dia");
  const [servico, setServico] = useState<FiltroServico>("tudo");

  const pontos = grafico[periodo] ?? [];
  const valor = (p: { agua: number; energia: number }) =>
    servico === "agua" ? p.agua : servico === "energia" ? p.energia : p.agua + p.energia;
  const maximo = Math.max(1, ...pontos.map(valor));
  const total = pontos.reduce((soma, p) => soma + valor(p), 0);
  const nomeServico = servico === "agua" ? "água" : servico === "energia" ? "energia" : "água e energia";
  const descricaoPeriodo = PERIODOS.find((p) => p.valor === periodo)?.descricao ?? "";

  const corBarra =
    servico === "agua"
      ? "bg-sky-500/75 dark:bg-sky-400/70"
      : servico === "energia"
        ? "bg-amber-500/75 dark:bg-amber-400/70"
        : "bg-emerald-500/70 dark:bg-emerald-400/60";

  return (
    <div className="mt-4 rounded-xl border border-border bg-muted/40 p-4 dark:border-white/8 dark:bg-black/20">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <BarChart3 className="h-4 w-4 text-muted-foreground" />
            Interrupções por período
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {total} {total === 1 ? "relato" : "relatos"} · {descricaoPeriodo}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Filtrar por serviço"
            className="inline-flex items-center gap-0.5 rounded-lg border border-border bg-card/70 p-0.5 dark:border-white/10 dark:bg-white/5"
          >
            {SERVICOS.map((s) => (
              <button
                key={s.valor}
                type="button"
                onClick={() => setServico(s.valor)}
                aria-pressed={servico === s.valor}
                className={cn(classeBotao, servico === s.valor ? classeAtivo : classeInativo)}
              >
                {s.rotulo}
              </button>
            ))}
          </div>
          <div
            role="group"
            aria-label="Filtrar por período"
            className="inline-flex items-center gap-0.5 rounded-lg border border-border bg-card/70 p-0.5 dark:border-white/10 dark:bg-white/5"
          >
            {PERIODOS.map((p) => (
              <button
                key={p.valor}
                type="button"
                onClick={() => setPeriodo(p.valor)}
                aria-pressed={periodo === p.valor}
                title={p.descricao}
                className={cn(classeBotao, periodo === p.valor ? classeAtivo : classeInativo)}
              >
                {p.rotulo}
              </button>
            ))}
          </div>
        </div>
      </div>

      {total === 0 ? (
        <p className="mt-4 text-xs text-muted-foreground">
          Sem relatos no período selecionado.
        </p>
      ) : null}

      {total > 0 && <div
        role="img"
        aria-label={`Faltas de ${nomeServico} por ${periodo === "dia" ? "dia" : periodo === "mes" ? "mês" : "ano"}: ${total} no período`}
        className="mt-2 flex h-40 items-end gap-0.5 pb-1 sm:gap-2"
      >
        {pontos.map((p, i) => {
          const v = valor(p);
          const altura = v === 0 ? 4 : Math.max(8, Math.round((v / maximo) * 100));
          return (
            <div
              key={`${periodo}-${i}`}
              className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
              title={`${p.rotulo}: ${v} ${v === 1 ? "falta" : "faltas"}`}
            >
              <span
                className={cn(
                  "text-[10px] tabular-nums",
                  v > 0 ? "font-semibold text-foreground" : "text-transparent",
                )}
              >
                {v}
              </span>
              <div className="flex h-28 w-full items-end justify-center">
                <div
                  className={cn("w-full max-w-9 rounded-t-md", v > 0 ? corBarra : "bg-zinc-300/70 dark:bg-white/10")}
                  style={{ height: `${v > 0 ? altura : 4}%` }}
                />
              </div>
              <span className="max-w-full truncate text-[10px] text-muted-foreground">
                {periodo === "dia" ? p.rotulo.slice(0, 2) : p.rotulo}
              </span>
            </div>
          );
        })}
      </div>}
    </div>
  );
}
