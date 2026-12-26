import { useEffect, useState } from "react";
import { buscarOcorrencia, type Ocorrencia } from "@/lib/api";
import { fmtDuracao, fmtHoraIso, fmtNumero } from "@/lib/format";

function useAgora(intervalo = 30_000) {
  const [agora, setAgora] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setAgora(Date.now()), intervalo);
    return () => clearInterval(id);
  }, [intervalo]);
  return agora;
}

/** Tempo decorrido e contagem até a previsão. Prazo vencido não quer dizer que o serviço voltou. */
export function Andamento({ inicio, previsao }: { inicio: string | null; previsao: string | null }) {
  const agora = useAgora();
  const comecou = inicio ? new Date(inicio).getTime() : null;
  const fim = previsao ? new Date(previsao).getTime() : null;
  if (comecou && comecou > agora) return <p className="font-semibold text-foreground">Começa em {fmtDuracao(comecou - agora)}</p>;
  return (
    <p className="font-semibold text-foreground">
      {comecou ? `Há ${fmtDuracao(agora - comecou)}` : "Início não informado"}
      <span className="font-normal text-muted-foreground"> · </span>
      {!fim ? "Sem previsão informada" : fim > agora ? `Retorno previsto em ${fmtDuracao(fim - agora)}` : <span className="text-amber-800 dark:text-amber-200">Previsão ultrapassada. Aguardando atualização</span>}
    </p>
  );
}

const quando = (v: string | null) => (v ? fmtHoraIso(v) : "sem previsão");
function descrever(e: Ocorrencia["eventos"][number], i: number): string {
  if (e.tipo === "registrada" && i > 0) return "Voltou à lista da fonte oficial";
  if (e.tipo === "registrada") return `Identificada pelo CaiuAI${e.para ? `, com previsão para ${quando(e.para)}` : ", sem previsão"}`;
  if (e.tipo === "previsao") return e.de ? `Previsão mudou de ${quando(e.de)} para ${quando(e.para)}` : `Previsão informada: ${quando(e.para)}`;
  if (e.tipo === "equipe") return `Equipe: ${e.para ?? "sem informação"}`;
  if (e.tipo === "situacao") return "Situação atualizada pela fonte";
  if (e.tipo === "consumidores") return `Consumidores afetados: de ${fmtNumero(Number(e.de))} para ${fmtNumero(Number(e.para))}`;
  return "Saiu da lista da fonte oficial";
}

export function LinhaDoTempo({ id }: { id: number }) {
  const [aberta, setAberta] = useState(false);
  const [dados, setDados] = useState<Ocorrencia | null>(null);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    if (!aberta) return;
    const ctrl = new AbortController();
    setErro(false);
    buscarOcorrencia(id, ctrl.signal).then(setDados).catch(() => { if (!ctrl.signal.aborted) setErro(true); });
    return () => ctrl.abort();
  }, [aberta, id]);
  return (
    <details onToggle={e => setAberta(e.currentTarget.open)}>
      <summary className="cursor-pointer text-sm font-medium text-blue-700 dark:text-blue-300">Linha do tempo</summary>
      {erro ? <p role="alert" className="mt-2">Não foi possível carregar a linha do tempo.</p> : !dados ? <p className="mt-2 text-muted-foreground">Carregando…</p> : (
        <ol className="mt-3 ml-1.5 space-y-3 border-l-2 border-border pl-4">
          <li><span className="block text-xs text-muted-foreground">{fmtHoraIso(dados.inicio)}</span>Início informado pela fonte</li>
          {dados.eventos.map((e, i) => <li key={i}><span className="block text-xs text-muted-foreground">{fmtHoraIso(e.em)}</span>{descrever(e, i)}</li>)}
        </ol>
      )}
    </details>
  );
}
