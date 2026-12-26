import { lazy, Suspense, useEffect, useState } from "react";
import { ArrowUp } from "lucide-react";
import { AvisoPrivacidade } from "@/components/AvisoPrivacidade";
import { FaixaApp } from "@/components/FaixaApp";
import { Footer } from "@/components/Footer";
import { Navbar } from "@/components/Navbar";
import { lerRota, useEndereco } from "@/lib/rota";
import { cn } from "@/lib/utils";
import { contarPagina } from "@/lib/acessos";
import { Inicio } from "@/paginas/Inicio";
import { PaginaLocal } from "@/paginas/PaginaLocal";

const MapaEstado = lazy(() => import("@/paginas/MapaEstado"));
const Ranking = lazy(() => import("@/paginas/Ranking"));
const Admin = lazy(() => import("@/paginas/Admin"));
const Privacidade = lazy(() => import("@/paginas/Textos").then(m => ({ default: m.Privacidade })));
const Termos = lazy(() => import("@/paginas/Textos").then(m => ({ default: m.Termos })));

const TITULOS = { inicio: "CaiuAI — Energia e água no Paraná", mapa: "Mapa de falta de energia no Paraná agora | CaiuAI", ranking: "Ranking de interrupções de energia por município | CaiuAI",
  privacidade: "Política de privacidade | CaiuAI", termos: "Termos de uso | CaiuAI", admin: "Administração | CaiuAI" };

function VoltarAoTopo() {
  const [visivel, setVisivel] = useState(false);
  useEffect(() => {
    const atualizar = () => setVisivel(window.scrollY > 40);
    atualizar();
    window.addEventListener("scroll", atualizar, { passive: true });
    return () => window.removeEventListener("scroll", atualizar);
  }, []);
  if (!visivel) return null;
  return (
    <button type="button" aria-label="Voltar ao topo" title="Voltar ao topo"
      className="fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-50 grid size-11 cursor-pointer place-items-center rounded-xl border border-white/20 bg-blue-600 text-white shadow-lg transition hover:-translate-y-0.5 hover:bg-blue-700 sm:right-7 sm:bottom-7"
      onClick={() => {
        document.getElementById("inicio")?.focus({ preventScroll: true });
        window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
      }}>
      <ArrowUp size={20} />
    </button>
  );
}

export default function App() {
  const endereco = useEndereco();
  const [caminho, busca = ""] = endereco.split("?");
  const rota = lerRota(caminho);
  // A página de cidade põe o próprio título quando os dados chegam.
  useEffect(() => { if (rota.pagina !== "local") document.title = TITULOS[rota.pagina]; }, [rota.pagina]);
  useEffect(() => contarPagina(caminho), [caminho]);
  return (
    <div className="relative flex min-h-dvh flex-col bg-background text-foreground">
      <Navbar caminho={caminho} />
      <FaixaApp />
      {/* A altura mínima evita que o rodapé pule enquanto os dados chegam. A administração não tem rodapé e cabe na tela. */}
      <main id="conteudo" tabIndex={-1} className={cn("flex-1 outline-none", rota.pagina === "admin" ? "flex flex-col" : "min-h-dvh")}>
        <Suspense fallback={<p className="mx-auto max-w-6xl px-4 py-10 sm:px-8">Carregando…</p>}>
          {rota.pagina === "mapa" ? <MapaEstado /> : rota.pagina === "ranking" ? <Ranking /> : rota.pagina === "admin" ? <Admin />
            : rota.pagina === "privacidade" ? <Privacidade /> : rota.pagina === "termos" ? <Termos />
            : rota.pagina === "local" ? <PaginaLocal servico={rota.servico} cidade={rota.cidade} bairro={rota.bairro} /> : <Inicio busca={busca} />}
        </Suspense>
      </main>
      {rota.pagina !== "admin" && <Footer />}
      <VoltarAoTopo />
      {rota.pagina !== "admin" && <AvisoPrivacidade />}
    </div>
  );
}
