import { useEffect, useState } from "react";
import { Barras } from "@/components/Barras";
import { LinhaDoTempo } from "@/components/Andamento";
import { buscarHistorico, type Historico, type Selecao } from "@/lib/api";
import { fmtDuracao, fmtHoraIso, fmtNumero, motivoLegivel, tituloBairro } from "@/lib/format";

const PERIODOS = [["24h", "24 horas"], ["7d", "7 dias"], ["30d", "30 dias"], ["90d", "90 dias"], ["12m", "12 meses"], ["datas", "Escolher datas"]] as const;
const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const campo = "h-10 rounded-lg border border-border bg-card px-3 text-sm";
const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

function Numero({ rotulo, valor, nota }: { rotulo: string; valor: string; nota?: string }) {
  return (
    <div className="rounded-xl border border-border bg-muted/40 p-3.5 dark:border-white/8 dark:bg-black/20">
      <dt className="text-xs text-muted-foreground">{rotulo}</dt>
      <dd className="mt-1 text-lg font-semibold tracking-tight">{valor}</dd>
      {nota && <dd className="mt-0.5 text-xs text-muted-foreground">{nota}</dd>}
    </div>
  );
}

function comparar(atual: number, antes: number) {
  if (atual === antes) return "igual ao período anterior";
  return `${Math.abs(atual - antes)} a ${atual > antes ? "mais" : "menos"} que no período anterior`;
}

/** Histórico oficial do endereço. Nada é estimado para o tempo em que não houve leitura da fonte. */
export function HistoricoLocal({ selecao }: { selecao: Selecao }) {
  const [aberto, setAberto] = useState(false);
  const [servico, setServico] = useState<"energia" | "agua">("energia");
  const [periodo, setPeriodo] = useState("30d");
  const [de, setDe] = useState("");
  const [ate, setAte] = useState(hoje);
  const [dados, setDados] = useState<Historico | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    if (!aberto || (periodo === "datas" && (!de || !ate))) return;
    const ctrl = new AbortController();
    setErro("");
    setDados(null);
    buscarHistorico(selecao, servico, periodo === "datas" ? { de, ate } : { periodo }, ctrl.signal)
      .then(setDados).catch(e => { if (!ctrl.signal.aborted) setErro((e as Error).message); });
    return () => ctrl.abort();
  }, [aberto, selecao, servico, periodo, de, ate]);

  const cor = `var(--${servico})`;
  const unidade: [string, string] = ["interrupção", "interrupções"];
  return (
    <details className="mt-4 rounded-xl border border-border bg-card" onToggle={e => { if (e.target === e.currentTarget) setAberto(e.currentTarget.open); }}>
      <summary className="cursor-pointer px-5 py-4 text-sm font-semibold">Histórico oficial deste endereço</summary>
      <div className="px-5 pb-5 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Serviço" className={campo} value={servico} onChange={e => setServico(e.target.value as typeof servico)}><option value="energia">Energia · Copel</option><option value="agua">Água · Sanepar</option></select>
          <select aria-label="Período" className={campo} value={periodo} onChange={e => setPeriodo(e.target.value)}>{PERIODOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
          {periodo === "datas" && <>
            <label>De <input type="date" className={campo} value={de} max={ate} onChange={e => setDe(e.target.value)} /></label>
            <label>até <input type="date" className={campo} value={ate} min={de} max={hoje()} onChange={e => setAte(e.target.value)} /></label>
          </>}
        </div>

        <div aria-live="polite" className="mt-4">
          {erro ? <p role="alert">{erro}</p> : !dados ? <p className="text-muted-foreground">{periodo === "datas" && !de ? "Escolha a data inicial, de até 12 meses atrás." : "Carregando histórico…"}</p> : !dados.monitoradoDesde ? (
            <p className="leading-relaxed">
              {servico === "agua"
                ? "Ainda não acompanhamos a água deste endereço. A Sanepar só responde por endereço, então o histórico começa quando alguém ativa os avisos para ele."
                : "Não houve leitura da Copel neste período."}
            </p>
          ) : (
            <>
              <p className="leading-relaxed text-muted-foreground">
                Acompanhado desde {fmtHoraIso(dados.monitoradoDesde)}, por {fmtDuracao(dados.monitoradoMs)} no período.
                {dados.lacunas.length > 0 && ` Houve ${dados.lacunas.length === 1 ? "uma pausa" : `${dados.lacunas.length} pausas`} na leitura, fora das contas.`}
              </p>
              <dl className="mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
                <Numero rotulo="Interrupções" valor={fmtNumero(dados.quantidade)} nota={dados.anterior ? comparar(dados.quantidade, dados.anterior.quantidade) : dados.programadas ? `${dados.programadas} programadas` : undefined} />
                <Numero rotulo="Duração média" valor={dados.mediaMs === null ? "Sem dado" : fmtDuracao(dados.mediaMs)} nota={dados.maiorMs === null ? undefined : `Maior: ${fmtDuracao(dados.maiorMs)}`} />
                <Numero rotulo="Tempo com interrupção" valor={dados.semServicoMs ? fmtDuracao(dados.semServicoMs) : "Nenhum"} />
                <Numero rotulo="Tempo sem registro de falta" valor={dados.disponibilidade === null ? "Sem dado" : `${(dados.disponibilidade * 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`} nota={dados.disponibilidade === null ? "Exige um dia de leitura" : "do tempo acompanhado"} />
              </dl>
              {dados.quantidade > 0 && (
                <div className="mt-6 grid gap-7 lg:grid-cols-3">
                  <Barras titulo="Por data" cor={cor} unidade={unidade} dados={dados.serie.map(p => ({ rotulo: p.rotulo.length === 7 ? `${p.rotulo.slice(5)}/${p.rotulo.slice(2, 4)}` : `${p.rotulo.slice(8)}/${p.rotulo.slice(5, 7)}`, valor: p.total }))} />
                  <Barras titulo="Por horário de início" cor={cor} unidade={unidade} dados={dados.porHora.map((valor, h) => ({ rotulo: `${h}h`, valor }))} />
                  <Barras titulo="Por dia da semana" cor={cor} unidade={unidade} dados={dados.porSemana.map((valor, i) => ({ rotulo: DIAS[i].slice(0, 3), nome: DIAS[i], valor }))} />
                </div>
              )}
              {dados.ocorrencias.length > 0 && (
                <ul className="mt-6 divide-y divide-border rounded-xl border border-border">
                  {dados.ocorrencias.map(o => (
                    <li key={o.id} className="space-y-1.5 px-4 py-3">
                      <p className="font-medium">{fmtHoraIso(o.inicio)} · {tituloBairro(o.bairro)}</p>
                      <p className="text-xs text-muted-foreground">
                        {o.emAndamento ? "Em andamento" : o.fimImpreciso ? "Terminou durante uma pausa na leitura" : `Durou ${fmtDuracao(o.duracaoMs ?? 0)}`}
                        {o.programada && " · Programada"}{o.motivo && ` · ${motivoLegivel(o.motivo)}`}
                        {o.consumidores ? ` · até ${fmtNumero(o.consumidores)} consumidores` : ""}
                      </p>
                      <LinhaDoTempo id={o.id} />
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </div>
    </details>
  );
}
