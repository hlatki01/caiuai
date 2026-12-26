import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { CircleAlert, ArrowUpRight, Map, MapPin, Droplet, Zap } from "lucide-react";
import { Notificacoes } from "@/components/Notificacoes";
import { Painel } from "@/components/Painel";
import { Resultados } from "@/components/Resultados";
import { SearchPanel } from "@/components/SearchPanel";
import { consultarSituacao, type Selecao, type Situacao } from "@/lib/api";
import { contarConsulta } from "@/lib/acessos";
import { idLocal, localDeSelecao, selecaoDeLocal, selecaoDoEndereco, type LocalSalvo } from "@/lib/locais";
import { useLocais } from "@/lib/useLocais";
import { rolagem } from "@/lib/utils";

const MapaCidade = lazy(() => import("@/components/MapaCidade"));

export function Inicio({ busca }: { busca: string }) {
  const [cidadeMapa, setCidadeMapa] = useState("");
  const [selecao, setSelecao] = useState<Selecao | null>(null);
  const [dados, setDados] = useState<Situacao | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [atualizadoEm, setAtualizadoEm] = useState<Date | null>(null);
  const L = useLocais();
  const seqRef = useRef(0);

  const consultar = useCallback(async (sel: Selecao, silencioso = false) => {
    const seq = ++seqRef.current;
    if (!silencioso) {
      setCarregando(true);
      setDados(null);
      setErro(null);
      setAtualizadoEm(null);
    }
    try {
      const resp = await consultarSituacao(sel);
      if (seq !== seqRef.current) return;
      if (resp.foraDeCobertura) {
        setErro("Essa localização está fora do Paraná. Por enquanto a consulta cobre só municípios paranaenses.");
        setDados(null);
        return;
      }
      setDados(resp);
      setErro(null);
      setAtualizadoEm(new Date());
    } catch (e) {
      if (seq !== seqRef.current) return;
      setErro(e instanceof Error ? e.message : "Não foi possível concluir a consulta.");
      if (!silencioso) setDados(null);
    } finally {
      if (seq === seqRef.current) setCarregando(false);
    }
  }, []);

  function aoConsultar(sel: Selecao) {
    setCidadeMapa("");
    setSelecao(sel);
    contarConsulta(sel.municipio);
    void consultar(sel);
    setTimeout(() => {
      document.getElementById("consulta")?.scrollIntoView({ behavior: rolagem(), block: "start" });
    }, 80);
  }

  function abrirMapa(cidade: string) {
    ++seqRef.current;
    setSelecao(null);
    setDados(null);
    setCarregando(false);
    setErro(null);
    setCidadeMapa(cidade);
    setTimeout(() => document.getElementById("mapa-cidade")?.scrollIntoView({ behavior: rolagem() }), 80);
  }

  const localAtual = selecao && L.todos.find(l => l.id === idLocal(selecao.municipio, selecao.rua));

  async function remover(local: LocalSalvo) {
    if (!window.confirm(`Remover ${local.rua} e cancelar os avisos vinculados a este navegador?`)) return;
    if (!await L.remover(local)) setErro("Não foi possível confirmar a remoção. Os avisos podem continuar ativos. Tente novamente.");
  }

  // Links das mensagens, dos avisos recebidos e da volta do acesso por e-mail.
  useEffect(() => {
    const sel = selecaoDoEndereco(busca);
    const voltaDaConta = new URLSearchParams(busca).has("conta");
    if (sel) aoConsultar(sel);
    if (voltaDaConta) setTimeout(() => document.getElementById("notificacoes")?.scrollIntoView(), 80);
    // O endereço consultado não fica na barra nem volta ao recarregar.
    if (sel || voltaDaConta) history.replaceState(null, "", "/");
  }, [busca]);

  // Atualiza sozinho a cada 2 minutos enquanto a aba estiver visível.
  useEffect(() => {
    if (!selecao) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") void consultar(selecao, true);
    }, 120_000);
    return () => clearInterval(id);
  }, [selecao, consultar]);

  return (
    <>
        <section id="inicio" tabIndex={-1} className="mx-auto max-w-6xl px-4 pt-6 pb-7 outline-none sm:px-8 sm:pt-8">
          <div className="painel-busca">
            <div className="arte-mapa" aria-hidden="true">
              <span className="marcador energia"><Zap size={21} strokeWidth={2.4} /></span>
              <span className="marcador agua"><Droplet size={21} strokeWidth={2.4} /></span>
            </div>
            <div className="relative z-10 max-w-[650px]">
              <div className="mb-4 flex items-center gap-2 text-xs font-medium text-blue-100">
                <MapPin size={15} className="text-cyan-300" /> Paraná <span className="text-blue-300/60">/</span> 399 municípios
              </div>
              <h1 className="text-[clamp(1.6rem,8vw,1.875rem)] leading-[1.13] font-semibold tracking-[-0.04em] text-white sm:text-[42px]">Energia e água <span className="whitespace-nowrap">na sua região</span></h1>
              <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">Consulte interrupções da Copel e da Sanepar e receba avisos.</p>
              <SearchPanel key={cidadeMapa || (selecao ? idLocal(selecao.municipio, selecao.rua) : "inicio")} atual={selecao ?? (cidadeMapa ? { tipo: "cidade", rua: cidadeMapa, municipio: cidadeMapa } : null)} onMapa={abrirMapa} onConsultar={aoConsultar} onAviso={setErro} carregando={carregando} />
            </div>
          </div>
        </section>

        {erro && (
          <div className="mx-auto w-full max-w-3xl px-5 pb-6 sm:px-8">
            <div
              role="alert"
              className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-900 backdrop-blur dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-100"
            >
              <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" />
              <p>{erro}</p>
            </div>
          </div>
        )}

        {cidadeMapa && (
          <section id="mapa-cidade" className="w-full scroll-mt-24 pb-10">
            <Suspense fallback={<p>Carregando mapa…</p>}>
              <MapaCidade key={cidadeMapa} municipio={cidadeMapa} onConsultar={aoConsultar} />
            </Suspense>
          </section>
        )}

        {(carregando || dados) && selecao && (
          <Resultados
            selecao={selecao}
            dados={dados}
            carregando={carregando}
            atualizadoEm={atualizadoEm}
            onAtualizar={() => void consultar(selecao)}
            salvo={!!localAtual}
            onMapa={() => abrirMapa(selecao.municipio)}
            onSalvar={() => (localAtual ? void remover(localAtual) : L.salvar(localDeSelecao(selecao)))}
          />
        )}

        {!dados && !carregando && <Painel />}

        <Notificacoes L={L} onAbrirLocal={l => aoConsultar(selecaoDeLocal(l))} onRemoverLocal={l => void remover(l)} />

        <section className="mx-auto w-full max-w-6xl scroll-mt-24 px-4 pt-3 pb-10 sm:px-8" id="mapas">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold tracking-tight">Mapas da comunidade</h2>
            <button className="cursor-pointer text-sm font-medium text-blue-700 hover:underline dark:text-blue-300"
              onClick={() => { const campo = document.querySelector<HTMLInputElement>("#local"); campo?.select(); campo?.focus(); window.scrollTo({top:0}); }}>
              Outra cidade
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[...new Set([...L.todos.map(l => l.municipio), "Curitiba", "Londrina", "Maringá", "Cascavel"])].slice(0,4).map(cidade => (
              <button type="button" key={cidade} onClick={() => abrirMapa(cidade)}
                className="group flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-card p-3 text-left text-sm font-semibold transition hover:border-blue-400 hover:shadow-sm sm:gap-3 sm:p-4">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-300"><Map size={17} /></span>
                <span className="min-w-0 flex-1 break-words">{cidade}</span>
                <ArrowUpRight size={16} className="shrink-0 text-muted-foreground group-hover:text-blue-600" />
              </button>
            ))}
          </div>
        </section>
    </>
  );
}
