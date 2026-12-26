import { Activity, Building2, Database, ShieldCheck } from "lucide-react";
import { BlurFade } from "@/components/ui/blur-fade";
import { MagicCard } from "@/components/ui/magic-card";
import { NumberTicker } from "@/components/ui/number-ticker";

const ESTATISTICAS = [
  {
    valor: 399,
    texto: null as string | null,
    sufixo: "",
    rotulo: "municípios cobertos",
    contexto: "Cobertura estadual",
    Icone: Building2,
  },
  {
    valor: null as number | null,
    texto: "10.724",
    sufixo: "",
    rotulo: "bairros mapeados",
    contexto: "Base Copel",
    Icone: Database,
  },
  {
    valor: 15,
    texto: null as string | null,
    sufixo: " min",
    rotulo: "de atualização do painel",
    contexto: "Copel em tempo real",
    Icone: Activity,
  },
  {
    valor: 3,
    texto: null as string | null,
    sufixo: "",
    rotulo: "fontes oficiais monitoradas",
    contexto: "Copel, Cocel e Sanepar",
    Icone: ShieldCheck,
  },
];

export function Stats() {
  return (
    <section id="cobertura" className="mx-auto w-full max-w-6xl scroll-mt-24 px-5 py-12 sm:px-8">
      <BlurFade inView inViewMargin="-80px">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-700 dark:text-emerald-300/80">Cobertura</p>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              O Paraná inteiro em um só lugar
            </h2>
          </div>
          <p className="max-w-sm text-sm text-muted-foreground">
            Do litoral à fronteira com a Argentina e o Paraguai, com dados públicos e sem cadastro.
          </p>
        </div>
      </BlurFade>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {ESTATISTICAS.map((e, i) => (
          <BlurFade key={e.rotulo} inView inViewMargin="-60px" delay={i * 0.07}>
            <MagicCard
              className="h-full rounded-2xl"
              gradientFrom="#34d399"
              gradientTo="#38bdf8"
              gradientColor="var(--magic-card-glow)"
              gradientOpacity={0.55}
            >
              <div className="flex h-full flex-col p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="grid h-9 w-9 place-items-center rounded-lg border border-border bg-secondary/70 text-emerald-700 dark:border-white/10 dark:bg-white/5 dark:text-emerald-300">
                    <e.Icone className="h-4 w-4" />
                  </span>
                  <span className="text-right text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/80 dark:text-slate-500">
                    {e.contexto}
                  </span>
                </div>
                <p className="mt-4 text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
                  {e.valor != null ? (
                    <NumberTicker value={e.valor} className="text-foreground dark:text-white" />
                  ) : (
                    <span className="tabular-nums tracking-wider">{e.texto}</span>
                  )}
                  <span className="text-muted-foreground">{e.sufixo}</span>
                </p>
                <p className="mt-1 text-sm text-muted-foreground">{e.rotulo}</p>
              </div>
            </MagicCard>
          </BlurFade>
        ))}
      </div>
    </section>
  );
}
