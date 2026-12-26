import { useState } from "react";
import { Menu, X } from "lucide-react";
import { CentralAvisos } from "@/components/CentralAvisos";
import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { aoNavegar, ir } from "@/lib/rota";

const LINKS = [["/", "Consulta"], ["/mapa", "Mapa"], ["/ranking", "Ranking"], ["/#notificacoes", "Meus locais"]] as const;
const botao = "grid size-9 place-items-center rounded-lg border border-border bg-card/70 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 dark:border-white/10 dark:bg-white/5 dark:hover:text-white";

export function Navbar({ caminho }: { caminho: string }) {
  const [aberto, setAberto] = useState(false);
  const links = (classe: string) => LINKS.map(([href, nome]) => (
    <a key={href} href={href} aria-current={caminho === href ? "page" : undefined} className={classe}
      onClick={e => { e.preventDefault(); setAberto(false); ir(href); }}>{nome}</a>
  ));
  return (
    <header className="sticky top-0 z-50 border-b border-border bg-card/95 pt-[env(safe-area-inset-top)] backdrop-blur-xl">
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-10 focus:rounded-lg focus:bg-blue-700 focus:px-4 focus:py-2 focus:text-white">Pular para o conteúdo</a>
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-5 sm:px-8">
        <a href="/" onClick={aoNavegar} aria-label="caiuai — início"><Logo /></a>
        <nav className="hidden items-center gap-7 text-sm md:flex" aria-label="Navegação principal">
          {links("text-muted-foreground transition-colors hover:text-foreground aria-[current=page]:font-semibold aria-[current=page]:text-foreground")}
        </nav>
        <div className="flex items-center gap-2">
          <CentralAvisos className={botao} />
          <ThemeToggle />
          <button type="button" className={`${botao} md:hidden`} aria-expanded={aberto} aria-controls="menu-celular" aria-label={aberto ? "Fechar menu" : "Abrir menu"} onClick={() => setAberto(a => !a)}>
            {aberto ? <X size={17} /> : <Menu size={17} />}
          </button>
        </div>
      </div>
      {aberto && (
        <nav id="menu-celular" aria-label="Navegação principal" className="border-t border-border bg-card px-5 py-2 md:hidden">
          {links("block py-3 text-sm font-medium aria-[current=page]:text-blue-700 dark:aria-[current=page]:text-blue-300")}
        </nav>
      )}
    </header>
  );
}
