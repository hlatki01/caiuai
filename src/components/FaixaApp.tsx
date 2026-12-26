import { useEffect, useState } from "react";
import { CloudOff, Download, RefreshCw, Share, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fmtHoraIso } from "@/lib/format";
import { atualizarVersao, ehIOS, instalado, instalar, usePodeInstalar, useVersaoNova } from "@/lib/pwa";

/** Sem conexão, os dados guardados aparecem com o horário em que foram lidos. */
export function FaixaApp() {
  const versaoNova = useVersaoNova();
  const [semRede, setSemRede] = useState(!navigator.onLine);
  const [guardadoEm, setGuardadoEm] = useState<string | null>(null);
  useEffect(() => {
    const rede = () => setSemRede(!navigator.onLine);
    const origem = (e: Event) => setGuardadoEm((e as CustomEvent<string | null>).detail);
    addEventListener("online", rede);
    addEventListener("offline", rede);
    addEventListener("origem-dos-dados", origem);
    return () => {
      removeEventListener("online", rede);
      removeEventListener("offline", rede);
      removeEventListener("origem-dos-dados", origem);
    };
  }, []);

  return (
    <div role="status" className="text-sm font-medium">
      {(semRede || guardadoEm) && (
        <p className="flex items-center justify-center gap-2 bg-amber-100 px-4 py-2 text-center text-amber-950">
          <CloudOff size={16} className="shrink-0" />
          {guardadoEm ? `Sem conexão. Dados de ${fmtHoraIso(guardadoEm)}, que podem ter mudado.` : "Sem conexão. As consultas voltam quando a internet voltar."}
        </p>
      )}
      {versaoNova && (
        <div className="flex flex-wrap items-center justify-center gap-3 bg-blue-700 px-4 py-2 text-white">
          Há uma versão nova do CaiuAI.
          <button type="button" onClick={atualizarVersao} className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-white px-3 font-semibold text-blue-800"><RefreshCw size={14} /> Atualizar</button>
        </div>
      )}
    </div>
  );
}

const CHAVE = "instalar-dispensado";
/** Convite para instalar. No iPhone, os avisos só funcionam pelo ícone na tela de início. */
export function ConviteInstalar() {
  const pode = usePodeInstalar();
  const [fechado, setFechado] = useState(() => { try { return !!localStorage.getItem(CHAVE); } catch { return true; } });
  if (fechado || instalado() || (!pode && !ehIOS())) return null;
  return (
    <aside aria-label="Instalar o aplicativo" className="mb-4 flex items-start gap-3 rounded-xl border border-border bg-card p-4 text-sm">
      <Download size={20} className="mt-0.5 shrink-0 text-blue-600 dark:text-blue-300" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">Instale o CaiuAI neste aparelho</p>
        {pode ? (
          <>
            <p className="mt-1 text-muted-foreground">Abre como aplicativo e recebe avisos mesmo fechado.</p>
            <Button type="button" size="sm" className="mt-3" onClick={() => void instalar()}>Instalar</Button>
          </>
        ) : (
          <p className="mt-1 text-muted-foreground">
            No iPhone, toque em <Share size={14} className="inline" aria-hidden="true" /> <strong>Compartilhar</strong> e em <strong>Adicionar à Tela de Início</strong>. Depois abra pelo ícone para ligar os avisos.
          </p>
        )}
      </div>
      <button type="button" aria-label="Dispensar convite de instalação" onClick={() => { try { localStorage.setItem(CHAVE, "1"); } catch { /* sem armazenamento */ } setFechado(true); }}
        className="grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-secondary"><X size={16} /></button>
    </aside>
  );
}
