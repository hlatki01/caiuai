import { useCallback, useEffect, useRef, useState } from "react";
import {
  assinarPush, configInscricoes, copiarAvisos, gerenciarAvisos, getJson, meusCanais, postJson, salvarPreferencias,
  type Canal, type CanalLocal, type Preferencias,
} from "./api";
import { gravarLocais, idLocal, lerLocais, localDeSelecao, selecaoDeLocal, type LocalSalvo } from "./locais";
import { estadoPermissao, gravarAtivados, lerAtivados, pedirPermissao, verificarLocais } from "./notificacoes";
import { assinaturaPush, suportaPush } from "./pwa";

export type Conta = { email: string; locais: LocalSalvo[]; revisao: number };
const CHAVE_REVISAO = "conta-revisao";

/** O que já existe vem primeiro; os que só existem neste aparelho entram no fim. */
export const juntar = (a: LocalSalvo[], b: LocalSalvo[]) => [...a, ...b.filter(l => !a.some(x => x.id === l.id))];

const lerRevisao = () => {
  const n = Number(localStorage.getItem(CHAVE_REVISAO) ?? NaN);
  return Number.isInteger(n) ? n : null;
};

/** Locais salvos e avisos deste navegador, com a conta opcional que os leva a outros aparelhos. */
export function useLocais() {
  const [locais, setLocais] = useState<LocalSalvo[]>(lerLocais);
  const [canais, setCanais] = useState<CanalLocal[]>([]);
  const [ativados, setAtivados] = useState<string[]>(lerAtivados);
  const [perm, setPerm] = useState(estadoPermissao);
  const [conta, setConta] = useState<Conta | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState("");
  const versao = useRef(0);
  const alterando = useRef(false);
  const chavePush = useRef("");

  // Avisos confirmados em outro aparelho também viram locais na lista.
  const todos = [...locais];
  for (const canal of canais) {
    const item = localDeSelecao(canal);
    if (!todos.some(l => l.id === item.id)) todos.push(item);
  }
  const doLocal = (id: string) => canais.filter(c => idLocal(c.municipio, c.rua) === id);
  const desktopLigado = (id: string) => ativados.includes(id) || doLocal(id).some(c => c.canal === "Desktop" && c.ativo);

  /* ------------------------------- Conta ------------------------------ */

  const guardar = useCallback((lista: LocalSalvo[]) => {
    gravarLocais(lista);
    setLocais(lista);
  }, []);

  const enviarLocais = useCallback(async (lista: LocalSalvo[], revisao: number) => {
    let r = await postJson<{ locais: LocalSalvo[]; revisao: number; conflito?: boolean }>("/api/conta/locais", { locais: lista, revisao });
    if (r.conflito) {
      const juntos = juntar(r.locais, lista);
      r = await postJson("/api/conta/locais", { locais: juntos, revisao: r.revisao });
    }
    if (r.conflito) throw new Error("A lista mudou em outro aparelho. Atualize a página.");
    localStorage.setItem(CHAVE_REVISAO, String(r.revisao));
    guardar(r.locais);
    setConta(c => c && { ...c, revisao: r.revisao });
  }, [guardar]);

  /** Grava neste navegador e, com conta, nos outros aparelhos. */
  const mudarLista = useCallback((lista: LocalSalvo[]) => {
    guardar(lista);
    const revisao = lerRevisao();
    if (conta && revisao !== null) {
      enviarLocais(lista, revisao).catch(() => setAviso("Salvo neste aparelho. A sincronização será tentada de novo."));
    }
  }, [conta, enviarLocais, guardar]);

  const sincronizar = useCallback(async () => {
    const { conta: atual } = await getJson<{ conta: Conta | null }>("/api/conta");
    setConta(atual);
    if (!atual) return localStorage.removeItem(CHAVE_REVISAO);
    const minha = lerRevisao();
    if (minha === null) await enviarLocais(juntar(atual.locais, lerLocais()), atual.revisao);
    else if (atual.revisao > minha) {
      localStorage.setItem(CHAVE_REVISAO, String(atual.revisao));
      guardar(atual.locais);
    }
  }, [enviarLocais, guardar]);

  /* ----------------------------- Atualização --------------------------- */

  const atualizar = useCallback(() => {
    if (alterando.current) return;
    const minha = ++versao.current;
    meusCanais().then(r => {
      if (minha === versao.current) setCanais(c => (JSON.stringify(c) === JSON.stringify(r.canais) ? c : r.canais));
    }).catch(() => {
      if (minha === versao.current && navigator.onLine) setAviso("Não foi possível verificar os canais do servidor. Atualize a página.");
    });
    sincronizar().catch(() => {});
  }, [sincronizar]);

  useEffect(() => {
    function outraAba(e: StorageEvent) {
      if (e.key && !["locais-salvos", "avisos-locais-ativos"].includes(e.key)) return;
      setLocais(lerLocais());
      setAtivados(lerAtivados());
      atualizar();
    }
    atualizar();
    configInscricoes().then(c => { chavePush.current = c.push; }).catch(() => {});
    addEventListener("focus", atualizar);
    addEventListener("canais-alterados", atualizar);
    addEventListener("storage", outraAba);
    return () => {
      ++versao.current;
      removeEventListener("focus", atualizar);
      removeEventListener("canais-alterados", atualizar);
      removeEventListener("storage", outraAba);
    };
  }, [atualizar]);

  // Sem Web Push, confere os locais a cada 2 minutos enquanto a página estiver aberta.
  useEffect(() => {
    const vigiados = todos.filter(l => ativados.includes(l.id));
    if (perm !== "concedida" || !vigiados.length) return;
    void verificarLocais(vigiados);
    const id = setInterval(() => {
      if (document.visibilityState === "visible") void verificarLocais(vigiados);
    }, 120_000);
    return () => clearInterval(id);
  }, [perm, ativados, locais, canais]);

  /** Liga o aviso neste aparelho: pelo servidor quando há Web Push, ou com a página aberta. */
  const ligarDesktop = useCallback(async (local: LocalSalvo) => {
    const assinatura = suportaPush() && chavePush.current ? await assinaturaPush(chavePush.current) : null;
    const outros = lerAtivados().filter(x => x !== local.id);
    if (assinatura) setCanais((await assinarPush(selecaoDeLocal(local), assinatura)).canais);
    const lista = assinatura ? outros : [...outros, local.id];
    gravarAtivados(lista);
    setAtivados(lista);
  }, []);

  // Quem já usava o aviso com a página aberta passa para o Web Push sem precisar religar.
  useEffect(() => {
    if (perm !== "concedida" || !suportaPush() || !ativados.length) return;
    const id = setTimeout(() => {
      void (async () => {
        for (const l of lerLocais().filter(x => lerAtivados().includes(x.id))) await ligarDesktop(l);
      })().catch(() => {});
    }, 3000);
    return () => clearTimeout(id);
  }, [perm, ativados.length, ligarDesktop]);

  /* ------------------------------- Ações ------------------------------- */

  async function executar(tarefa: () => Promise<string | void>, erroPadrao: string) {
    if (alterando.current) return false;
    alterando.current = true;
    ++versao.current;
    setOcupado(true);
    setAviso("");
    try {
      setAviso(await tarefa() || "");
      return true;
    } catch (e) {
      setAviso(e instanceof Error && e.message ? e.message : erroPadrao);
      return false;
    } finally {
      alterando.current = false;
      setOcupado(false);
    }
  }
  const INCERTO = "Não foi possível confirmar a alteração. Os avisos podem continuar ativos. Tente novamente.";

  async function garantirPermissao() {
    if (perm === "concedida") return;
    if (perm === "negado") throw new Error("As notificações estão bloqueadas neste navegador. Libere-as nas configurações do site e recarregue a página.");
    if (perm === "indisponivel") throw new Error("Este navegador não oferece notificações. No iPhone, adicione o CaiuAI à tela de início primeiro.");
    const nova = await pedirPermissao();
    setPerm(nova);
    if (nova !== "concedida") throw new Error("Permissão de notificações não concedida. Você ainda pode consultar seus locais quando quiser.");
  }

  function alternar(local: LocalSalvo, canal?: Canal) {
    const vinculados = doLocal(local.id).filter(c => !canal || c.canal === canal);
    const desktop = !canal || canal === "Desktop";
    const ligado = (desktop && ativados.includes(local.id)) || vinculados.some(c => c.ativo || c.pendente);
    return executar(async () => {
      if (!ligado && desktop && (canal || !vinculados.length)) {
        await garantirPermissao();
        await ligarDesktop(local);
      }
      if (vinculados.length) {
        const r = await gerenciarAvisos(selecaoDeLocal(local), ligado ? "pausar" : "retomar", canal);
        setCanais(r.canais);
        if (!r.vinculados) throw new Error(INCERTO);
      }
      if (ligado && desktop) {
        const lista = lerAtivados().filter(x => x !== local.id);
        gravarAtivados(lista);
        setAtivados(lista);
      }
      if (!locais.some(l => l.id === local.id)) mudarLista([...locais, local]);
      return `${canal ? `${canal} · ${local.rua} — ` : ""}${ligado ? "Avisos desativados." : "Avisos ativados."}`;
    }, INCERTO);
  }

  function alternarTodos(ligar: boolean) {
    return executar(async () => {
      if (canais.length) setCanais((await gerenciarAvisos(null, ligar ? "retomar" : "pausar")).canais);
      if (!ligar) {
        gravarAtivados([]);
        setAtivados([]);
      }
      return ligar ? "Todos os canais confirmados foram ativados." : "Todos os avisos foram pausados.";
    }, INCERTO);
  }

  const pausarPor = (local: LocalSalvo, horas: number) => executar(async () => {
    const r = await gerenciarAvisos(selecaoDeLocal(local), "pausar", undefined, horas);
    setCanais(r.canais);
    if (!r.vinculados) throw new Error("Confirme um canal deste local antes de pausar por um período.");
    return "Avisos pausados. Eles voltam sozinhos no fim do prazo.";
  }, INCERTO);

  const remover = (local: LocalSalvo) => executar(async () => {
    if (doLocal(local.id).length) setCanais((await gerenciarAvisos(selecaoDeLocal(local), "remover")).canais);
    const lista = lerAtivados().filter(x => x !== local.id);
    gravarAtivados(lista);
    setAtivados(lista);
    mudarLista(lerLocais().filter(l => l.id !== local.id));
    return "Local removido.";
  }, INCERTO);

  const copiar = (origem: LocalSalvo, destino: LocalSalvo) => executar(async () => {
    if (doLocal(origem.id).some(c => c.copiavel)) setCanais((await copiarAvisos(selecaoDeLocal(origem), selecaoDeLocal(destino))).canais);
    if (ativados.includes(origem.id) && !ativados.includes(destino.id)) {
      const lista = [...lerAtivados(), destino.id];
      gravarAtivados(lista);
      setAtivados(lista);
    }
    return `Configurações copiadas para ${destino.apelido || destino.rua}. Nenhuma mensagem foi enviada.`;
  }, "Não foi possível copiar as configurações.");

  const configurar = (local: LocalSalvo | null, preferencias: Preferencias, canal?: Canal) => executar(async () => {
    const r = await salvarPreferencias(local && selecaoDeLocal(local), preferencias, canal);
    setCanais(r.canais);
    if (!r.vinculados) throw new Error("Nenhum canal foi encontrado para configurar.");
    return local ? "Preferências salvas." : "Preferências salvas em todos os locais.";
  }, "Não foi possível salvar as preferências. Tente novamente.");

  const sair = () => executar(async () => {
    await postJson("/api/conta/sair", {});
    localStorage.removeItem(CHAVE_REVISAO);
    setConta(null);
    setCanais((await meusCanais()).canais);
    return "Você saiu da conta. Os locais continuam salvos neste aparelho.";
  }, "Não foi possível sair agora. Tente novamente.");

  return {
    todos, canais, conta, perm, aviso, ocupado, doLocal, desktopLigado, mudarLista, alternar, alternarTodos, pausarPor, remover, copiar, configurar, sair,
    salvar: (l: LocalSalvo) => mudarLista([...lerLocais(), l]),
    editar: (id: string, mudanca: Partial<LocalSalvo>) => mudarLista(todos.map(l => (l.id === id ? { ...l, ...mudanca } : l))),
    permitir: () => executar(async () => { await garantirPermissao(); return "Notificações liberadas neste aparelho."; }, ""),
  };
}
export type Locais = ReturnType<typeof useLocais>;
