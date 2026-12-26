import { ArrowUpRight } from "lucide-react";
import { Logo } from "@/components/Logo";

export function Footer() {
  return (
    <footer id="fontes" className="border-t border-border bg-card text-sm text-muted-foreground">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-5 px-5 py-6 sm:px-8">
        <div>
          <Logo compacto />
          <p className="mt-2 text-xs">Serviço independente · Paraná</p>
        </div>
        <p className="text-xs leading-5">Endereços e mapas<br />IBGE, Esri, ViaCEP e OpenStreetMap</p>
        <div className="flex flex-wrap gap-x-10 gap-y-3 pr-10">
          {[
            ["Copel", "0800 51 00 116", "https://cdn.copel.com/aneel-informacoes/index.html"],
            ["Sanepar", "0800 200 0115", "https://www.sanepar.com.br/esta-sem-agua"],
          ].map(([nome, telefone, url]) => (
            <div key={nome}>
              <a href={url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 font-semibold text-foreground hover:underline">
                {nome} <ArrowUpRight size={14} />
              </a>
              <a href={"tel:" + telefone.replaceAll(" ", "")} className="mt-1 block text-xs hover:underline">{telefone}</a>
            </div>
          ))}
        </div>
      </div>
    </footer>
  );
}
