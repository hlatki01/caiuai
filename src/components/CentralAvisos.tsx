import { useCallback, useEffect, useState } from "react";
import { Bell, CheckCheck, CircleAlert, CircleCheck, Clock } from "lucide-react";
import { Dialogo } from "@/components/Dialogo";
import { Button } from "@/components/ui/button";
import { buscarAvisos, marcarLidas, type AvisoRecebido } from "@/lib/api";
import { fmtHoraIso } from "@/lib/format";
import { enderecoDaSelecao, rotuloLocal } from "@/lib/locais";
import { ir } from "@/lib/rota";
import { cn } from "@/lib/utils";

const STATUS = { pendente: "na fila", enviando: "enviando", aceito: "enviado", entregue: "entregue", falhou: "não entregue" } as const;
const campo = "h-10 rounded-lg border border-border bg-card px-3 text-sm";

function Item({ aviso, onAbrir }: { aviso: AvisoRecebido; onAbrir: () => void }) {
  return (
    <li className={cn("border-b border-border last:border-0", !aviso.lido && "bg-blue-500/[0.06]")}>
      <button type="button" onClick={onAbrir} className="block w-full px-4 py-3.5 text-left hover:bg-secondary/60">
        <span className="flex items-start gap-2">
          {!aviso.lido && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-blue-600" role="img" aria-label="Não lido" />}
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{aviso.titulo}</span>
            <span className="block text-xs text-muted-foreground">{rotuloLocal(aviso.local)}, {aviso.local.municipio} · {fmtHoraIso(aviso.em)}</span>
            {aviso.linhas.map((l, i) => <span key={i} className="mt-1.5 block leading-relaxed">{l}</span>)}
            <span className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
              {aviso.canais.map(c => {
                const Icone = c.status === "falhou" ? CircleAlert : ["aceito", "entregue"].includes(c.status) ? CircleCheck : Clock;
                return <span key={c.canal} className="inline-flex items-center gap-1"><Icone size={13} />{c.canal}: {STATUS[c.status]}</span>;
              })}
            </span>
          </span>
        </span>
      </button>
    </li>
  );
}

/** Sino do topo com os avisos dos últimos dias, de todos os canais deste navegador ou da conta. */
export function CentralAvisos({ className }: { className?: string }) {
  const [aberta, setAberta] = useState(false);
  const [naoLidas, setNaoLidas] = useState(0);
  const [servico, setServico] = useState("");
  const [dias, setDias] = useState(30);
  const [itens, setItens] = useState<AvisoRecebido[] | null>(null);
  const [erro, setErro] = useState(false);

  const contar = useCallback(() => {
    buscarAvisos("", 30).then(r => setNaoLidas(r.naoLidas)).catch(() => {});
  }, []);
  useEffect(() => {
    const doServiceWorker = (e: MessageEvent) => { if (e.data === "aviso-novo") contar(); };
    contar();
    addEventListener("focus", contar);
    navigator.serviceWorker?.addEventListener("message", doServiceWorker);
    return () => {
      removeEventListener("focus", contar);
      navigator.serviceWorker?.removeEventListener("message", doServiceWorker);
    };
  }, [contar]);

  useEffect(() => {
    if (!aberta) return;
    const ctrl = new AbortController();
    setErro(false);
    setItens(null);
    buscarAvisos(servico, dias, ctrl.signal).then(r => setItens(r.itens)).catch(() => { if (!ctrl.signal.aborted) setErro(true); });
    return () => ctrl.abort();
  }, [aberta, servico, dias, naoLidas]);

  async function ler(ids?: number[]) {
    await marcarLidas(ids).catch(() => {});
    contar();
  }
  function abrir(aviso: AvisoRecebido) {
    void ler(aviso.ids);
    setAberta(false);
    ir(enderecoDaSelecao(aviso.local));
  }

  return (
    <>
      <button type="button" onClick={() => setAberta(true)} title="Avisos recebidos" className={cn("relative", className)}
        aria-label={naoLidas ? `Avisos recebidos, ${naoLidas} não ${naoLidas === 1 ? "lido" : "lidos"}` : "Avisos recebidos"}>
        <Bell className="h-4 w-4" />
        {naoLidas > 0 && <span className="absolute -top-1.5 -right-1.5 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-rose-700 px-1 text-[10px] font-bold text-white">{naoLidas > 9 ? "9+" : naoLidas}</span>}
      </button>
      {aberta && (
        <Dialogo titulo="Avisos recebidos" onFechar={() => setAberta(false)}>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <select aria-label="Serviço" className={campo} value={servico} onChange={e => setServico(e.target.value)}>
              <option value="">Todos os serviços</option><option value="energia">Energia</option><option value="agua">Água</option><option value="internet">Internet</option>
            </select>
            <select aria-label="Período" className={campo} value={dias} onChange={e => setDias(Number(e.target.value))}>
              <option value={1}>Últimas 24 horas</option><option value={7}>7 dias</option><option value={30}>30 dias</option><option value={90}>90 dias</option>
            </select>
            {naoLidas > 0 && <Button type="button" variant="ghost" onClick={() => void ler()}><CheckCheck /> Marcar tudo como lido</Button>}
          </div>
          <div className="mt-4 text-sm" aria-live="polite">
            {erro ? <p role="alert">Não foi possível carregar os avisos. Tente novamente.</p>
              : !itens ? <p className="text-muted-foreground">Carregando avisos…</p>
              : !itens.length ? <p className="text-muted-foreground">Nenhum aviso neste período. Eles aparecem aqui quando um dos seus locais tiver uma mudança.</p>
              : <ul className="overflow-hidden rounded-xl border border-border">{itens.map(a => <Item key={a.ids[0]} aviso={a} onAbrir={() => abrir(a)} />)}</ul>}
          </div>
          <a href="/#notificacoes" className="mt-4 inline-block text-sm font-medium text-blue-700 hover:underline dark:text-blue-300"
            onClick={e => { e.preventDefault(); setAberta(false); ir("/#notificacoes"); }}>
            Configurar meus avisos
          </a>
        </Dialogo>
      )}
    </>
  );
}
