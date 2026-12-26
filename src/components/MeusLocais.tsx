import { Bell, MapPin, X } from "lucide-react";
import { rotuloLocal, type LocalSalvo } from "@/lib/locais";

type Props = {
  locais: LocalSalvo[];
  onAbrir: (local: LocalSalvo) => void;
  onRemover: (id: string) => void;
};

export function MeusLocais({ locais, onAbrir, onRemover }: Props) {
  if (!locais.length) return null;

  return (
    <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-border bg-card/70 p-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-white/8 dark:bg-white/[0.025]">
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Meus locais</p>
        <ul className="mt-2 flex flex-wrap gap-2">
          {locais.map((l) => (
            <li
              key={l.id}
              className="flex items-center gap-1 rounded-full border border-border bg-secondary/60 pl-2.5 pr-1 text-xs text-foreground dark:border-white/10 dark:bg-white/5"
            >
              <button
                type="button"
                onClick={() => onAbrir(l)}
                title={`Consultar ${rotuloLocal(l)}, ${l.municipio}`}
                className="flex cursor-pointer items-center gap-1.5 py-1.5 transition-colors hover:text-sky-700 dark:hover:text-sky-300"
              >
                <MapPin className="h-3 w-3 text-muted-foreground" />
                <span className="max-w-52 truncate">{rotuloLocal(l)}</span>
                <span className="text-muted-foreground">· {l.municipio}</span>
              </button>
              <button
                type="button"
                onClick={() => onRemover(l.id)}
                aria-label={`Remover ${rotuloLocal(l)}, ${l.municipio}`}
                title="Remover local"
                className="grid h-6 w-6 cursor-pointer place-items-center rounded-full text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
              >
                <X className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
      </div>

      <a
        href="#notificacoes"
        className="inline-flex h-9 shrink-0 items-center justify-center gap-2 self-start rounded-full border border-border bg-card px-3.5 text-xs font-medium text-foreground/80 transition-colors hover:bg-secondary sm:self-center dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10"
      >
        <Bell className="h-3.5 w-3.5" />
        Gerenciar notificações
      </a>
    </div>
  );
}
