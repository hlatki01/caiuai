import { useCallback, useEffect, useRef, useState } from "react";
import { CircleAlert, ArrowUp, ArrowUpRight, Map, MapPin, Droplet, Zap } from "lucide-react";
import { Footer } from "@/components/Footer";
import { Navbar } from "@/components/Navbar";
import { Notificacoes } from "@/components/Notificacoes";
import { lazy, Suspense } from "react";
import { Resultados } from "@/components/Resultados";
import { SearchPanel } from "@/components/SearchPanel";
import { copiarAvisos, gerenciarAvisos, meusCanais, type CanalLocal, consultarSituacao, type Selecao, type Situacao } from "@/lib/api";
import { gravarLocais, idLocal, lerLocais, localDeSelecao, selecaoDeLocal, type LocalSalvo } from "@/lib/locais";
import {
  estadoPermissao,
  gravarAtivados,
  lerAtivados,
  pedirPermissao,
  verificarLocais,
  type EstadoPermissao,
} from "@/lib/notificacoes";

const MapaCidade = lazy(() => import("@/components/MapaCidade"));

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
  const [cidadeMapa, setCidadeMapa] = useState("");
  const [selecao, setSelecao] = useState<Selecao | null>(null);
  const [dados, setDados] = useState<Situacao | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [atualizadoEm, setAtualizadoEm] = useState<Date | null>(null);
  const [locais, setLocais] = useState<LocalSalvo[]>(lerLocais);
  const [perm, setPerm] = useState<EstadoPermissao>(estadoPermissao);
  const [ativados, setAtivados] = useState<string[]>(lerAtivados);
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
    void consultar(sel);
    setTimeout(() => {
      document.getElementById("consulta")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 80);
  }

  function abrirMapa(cidade: string) {
    ++seqRef.current;
    setSelecao(null);
    setDados(null);
    setCarregando(false);
    setErro(null);
    setCidadeMapa(cidade);
    setTimeout(() => document.getElementById("mapa-cidade")?.scrollIntoView({ behavior: "smooth" }), 80);
  }

  const [canais, setCanais] = useState<CanalLocal[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [avisoLocal, setAvisoLocal] = useState("");
  const versao = useRef(0);
  const alterando = useRef(false);
  const todos = [...locais];
  for (const canal of canais) {
    const item = localDeSelecao(canal);
    if (!todos.some(l => l.id === item.id)) todos.push(item);
  }
  const selecaoSalva = !!selecao && todos.some(l => l.id === idLocal(selecao.municipio, selecao.rua));

  useEffect(() => {
    function atualizar() {
      if (alterando.current) return;
      const atual = ++versao.current;
      meusCanais().then(r => {
        if (atual === versao.current) setCanais(c => JSON.stringify(c) === JSON.stringify(r.canais) ? c : r.canais);
      }).catch(() => {
        if (atual === versao.current) setAvisoLocal("Não foi possível verificar os canais do servidor. Atualize a página.");
      });
    }
    function sincronizar(evento: StorageEvent) {
      if (evento.key && !["locais-salvos", "avisos-locais-ativos"].includes(evento.key)) return;
      setLocais(lerLocais());
      setAtivados(lerAtivados());
      atualizar();
    }
    atualizar();
    window.addEventListener("focus", atualizar);
    window.addEventListener("canais-alterados", atualizar);
    window.addEventListener("storage", sincronizar);
    return () => {
      ++versao.current;
      window.removeEventListener("focus", atualizar);
      window.removeEventListener("canais-alterados", atualizar);
      window.removeEventListener("storage", sincronizar);
    };
  }, []);

  function alternarSalvarLocal() {
    if (!selecao || alterando.current) return;
    if (selecaoSalva) return void mudarLocal(idLocal(selecao.municipio, selecao.rua), true);
    const novos = [...locais, localDeSelecao(selecao)];
    setLocais(novos);
    gravarLocais(novos);
  }

  async function mudarLocal(id: string, remover = false, canal?: "Desktop" | CanalLocal["canal"]) {
    const local = todos.find(l => l.id === id);
    if (!local || alterando.current) return;
    const vinculados = canais.filter(c => idLocal(c.municipio, c.rua) === id && (!canal || c.canal === canal));
    const desktop = !canal || canal === "Desktop";
    const ligado = (desktop && ativados.includes(id)) || vinculados.some(c => c.ativo || c.pendente);
    const acao = remover ? "remover" : ligado ? "pausar" : "retomar";
    if (remover && !window.confirm(`Remover ${local.rua} e cancelar os avisos vinculados a este navegador?`)) return;
    alterando.current = true;
    ++versao.current;
    setOcupado(true);
    setAvisoLocal("");
    try {
      if (desktop && acao === "retomar" && !vinculados.length && !(await garantirPermissao())) return;
      if (canal !== "Desktop") {
        const resposta = await gerenciarAvisos(selecaoDeLocal(local), acao, canal);
        setCanais(resposta.canais);
        if (vinculados.length && !resposta.vinculados) throw Error("Vínculo indisponível");
      }
      if (desktop) {
        const ativos = lerAtivados().filter(x => x !== id);
        if (acao === "retomar" && (!vinculados.length || perm === "concedida")) ativos.push(id);
        gravarAtivados(ativos);
        setAtivados(ativos);
      }
      const salvos = lerLocais();
      const novos = remover ? salvos.filter(l => l.id !== id) : salvos.some(l => l.id === id) ? salvos : [...salvos, local];
      gravarLocais(novos);
      setLocais(novos);
      const situacao = remover ? "Local removido." : ligado ? "Avisos pausados." : "Avisos ativados.";
      setAvisoLocal(canal ? `${canal} · ${local.rua} — ${ligado ? "Avisos desativados." : "Avisos ativados."}` : situacao);
    } catch {
      const mensagem = "Não foi possível confirmar a alteração. Os avisos podem continuar ativos. Tente novamente.";
      setAvisoLocal(mensagem);
      if (remover) setErro(mensagem);
    } finally {
      alterando.current = false;
      setOcupado(false);
    }
  }

  async function copiarLocal(origem: LocalSalvo, destino: LocalSalvo) {
    if (alterando.current || origem.id === destino.id) return;
    alterando.current = true;
    ++versao.current;
    setOcupado(true);
    setAvisoLocal("");
    try {
      if (canais.some(c => c.copiavel && idLocal(c.municipio, c.rua) === origem.id)) {
        const resposta = await copiarAvisos(selecaoDeLocal(origem), selecaoDeLocal(destino));
        setCanais(resposta.canais);
      }
      const ativos = lerAtivados().filter(id => id !== destino.id);
      if (ativos.includes(origem.id)) ativos.push(destino.id);
      gravarAtivados(ativos);
      setAtivados(ativos);
      setAvisoLocal(`Configurações copiadas para ${destino.rua}. Nenhuma mensagem foi enviada.`);
    } catch (e) {
      setAvisoLocal(e instanceof Error ? e.message : "Não foi possível copiar as configurações.");
    } finally {
      alterando.current = false;
      setOcupado(false);
    }
  }

  function abrirLocal(local: LocalSalvo) {
    aoConsultar(selecaoDeLocal(local));
  }

  async function garantirPermissao(): Promise<boolean> {
    if (perm === "concedida") return true;
    if (perm === "negado") {
      setErro("As notificações estão bloqueadas neste navegador. Libere-as nas configurações do site e recarregue a página.");
      return false;
    }
    if (perm === "indisponivel") {
      setErro("Este navegador não oferece notificações.");
      return false;
    }
    const nova = await pedirPermissao();
    setPerm(nova);
    if (nova === "concedida") {
      setErro(null);
      return true;
    }
    setErro(
      nova === "negado"
        ? "Permissão de notificações negada. Você ainda pode consultar seus locais salvos quando quiser."
        : "Não foi possível ativar as notificações agora. Tente novamente.",
    );
    return false;
  }

  async function ativarNotificacoes() {
    await garantirPermissao();
  }

  // Enquanto houver avisos ligados, confere esses locais a cada 2 minutos.
  useEffect(() => {
    if (perm !== "concedida" || !ativados.length) return;
    const vigiados = todos.filter((l) => ativados.includes(l.id));
    if (!vigiados.length) return;
    void verificarLocais(vigiados);
    const id = setInterval(() => {
      if (document.visibilityState === "visible") void verificarLocais(vigiados);
    }, 120_000);
    return () => clearInterval(id);
  }, [perm, ativados, locais, canais]);

  // Atualiza sozinho a cada 2 minutos enquanto a aba estiver visível.
  useEffect(() => {
    if (!selecao) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") void consultar(selecao, true);
    }, 120_000);
    return () => clearInterval(id);
  }, [selecao, consultar]);

  return (
    <div className="relative flex min-h-screen flex-col bg-background text-foreground">
      <Navbar />

      <main className="flex-1">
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
              <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">Consulte interrupções da Copel e da Sanepar.</p>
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
            salvo={selecaoSalva}
            onMapa={() => abrirMapa(selecao.municipio)}
            onSalvar={alternarSalvarLocal}
          />
        )}

        <Notificacoes
          locais={todos}
          canais={canais}
          ocupado={ocupado}
          aviso={avisoLocal}
          perm={perm}
          ativados={ativados}
          onAlternarLocal={(id, canal) => void mudarLocal(id, false, canal)}
          onCopiar={(origem, destino) => void copiarLocal(origem, destino)}
          onPedirPermissao={() => void ativarNotificacoes()}
          onAbrirLocal={abrirLocal}
          onRemoverLocal={id => void mudarLocal(id, true)}
        />

        <section className="mx-auto w-full max-w-6xl scroll-mt-24 px-4 pt-3 pb-10 sm:px-8" id="mapas">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold tracking-tight">Mapas da comunidade</h2>
            <button className="cursor-pointer text-sm font-medium text-blue-700 hover:underline dark:text-blue-300"
              onClick={() => { const campo = document.querySelector<HTMLInputElement>("#local"); campo?.select(); campo?.focus(); window.scrollTo({top:0}); }}>
              Outra cidade
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[...new Set([...locais.map(l => l.municipio), "Curitiba", "Londrina", "Maringá", "Cascavel"])].slice(0,4).map(cidade => (
              <button type="button" key={cidade} onClick={() => abrirMapa(cidade)}
                className="group flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-card p-3 text-left text-sm font-semibold transition hover:border-blue-400 hover:shadow-sm sm:gap-3 sm:p-4">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-300"><Map size={17} /></span>
                <span className="min-w-0 flex-1 break-words">{cidade}</span>
                <ArrowUpRight size={16} className="shrink-0 text-muted-foreground group-hover:text-blue-600" />
              </button>
            ))}
          </div>
        </section>
      </main>

      <Footer />
      <VoltarAoTopo />
    </div>
  );
}
