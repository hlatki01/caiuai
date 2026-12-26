import { Monitor, Moon, Sun } from "lucide-react";
import { useTema, type Tema } from "@/lib/theme";
import { cn } from "@/lib/utils";

const OPCOES: { valor: Tema; rotulo: string; Icone: typeof Sun }[] = [
  { valor: "light", rotulo: "Claro", Icone: Sun },
  { valor: "dark", rotulo: "Escuro", Icone: Moon },
  { valor: "system", rotulo: "Sistema", Icone: Monitor },
];

export function ThemeToggle() {
  const { tema, definirTema } = useTema();

  return (
    <div
      role="group"
      aria-label="Tema da página"
      className="inline-flex items-center gap-0.5 rounded-lg border border-border bg-card/70 p-0.5 dark:border-white/10 dark:bg-white/5"
    >
      {OPCOES.map(({ valor, rotulo, Icone }) => {
        const ativo = tema === valor;
        return (
          <button
            key={valor}
            type="button"
            title={rotulo}
            aria-label={rotulo}
            aria-pressed={ativo}
            onClick={() => definirTema(valor)}
            className={cn(
              "grid h-7 w-7 cursor-pointer place-items-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60",
              ativo
                ? "bg-secondary text-foreground dark:bg-white/15 dark:text-white"
                : "text-muted-foreground hover:text-foreground dark:hover:text-white",
            )}
          >
            <Icone className="h-3.5 w-3.5" />
          </button>
        );
      })}
    </div>
  );
}
