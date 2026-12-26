import { Bell } from "lucide-react";
import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";

export function Navbar() {
  return (
    <header className="sticky top-0 z-50 border-b border-border bg-card/95 backdrop-blur-xl">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-5 sm:px-8">
        <a href="#inicio" aria-label="caiuai — início">
          <Logo />
        </a>

        <nav className="hidden items-center gap-7 text-sm text-muted-foreground md:flex" aria-label="Navegação principal">
          <a href="#inicio" className="transition-colors hover:text-foreground">
            Consulta
          </a>
          <a href="#mapas" className="transition-colors hover:text-foreground">
            Mapas
          </a>
          <a href="#fontes" className="transition-colors hover:text-foreground">
            Fontes
          </a>
        </nav>

        <div className="flex items-center gap-2">
          <a
            href="#notificacoes"
            aria-label="Notificações"
            title="Notificações"
            className="grid h-8 w-8 place-items-center rounded-lg border border-border bg-card/70 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 dark:border-white/10 dark:bg-white/5 dark:hover:text-white"
          >
            <Bell className="h-3.5 w-3.5" />
          </a>
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
