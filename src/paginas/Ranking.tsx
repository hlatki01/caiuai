import { useEffect, useState } from "react";
import { buscarRanking, type DadosRanking } from "@/lib/api";
import { fmtDuracao, fmtNumero } from "@/lib/format";
import { aoNavegar } from "@/lib/rota";

const ORDENS = { indice: "Índice por habitante", interrupcoes: "Número de interrupções", nome: "Nome" } as const;
const campo = "h-10 rounded-lg border border-border bg-card px-3 text-sm";

export default function Ranking() {
  const [dias, setDias] = useState(7);
  const [ordem, setOrdem] = useState<keyof typeof ORDENS>("indice");
  const [filtro, setFiltro] = useState("");
  const [d, setD] = useState<DadosRanking | null>(null);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    const ctrl = new AbortController();
    setD(null);
    setErro(false);
    buscarRanking(dias, ctrl.signal).then(setD).catch(() => { if (!ctrl.signal.aborted) setErro(true); });
    return () => ctrl.abort();
  }, [dias]);
  const cidades = (d?.cidades ?? []).map((c, i) => ({ ...c, posicao: i + 1 }))
    .sort((a, b) => (ordem === "nome" ? a.nome.localeCompare(b.nome) : b[ordem] - a[ordem]))
    .filter(c => c.nome.toLowerCase().includes(filtro.trim().toLowerCase()));
  const maximo = Math.max(0.1, ...(d?.cidades ?? []).map(c => c.indice));

  return (
    <article className="mx-auto w-full max-w-6xl px-4 py-7 sm:px-8">
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Ranking de interrupções de energia</h1>
      <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-muted-foreground">Municípios do Paraná com mais tempo de interrupção em relação à população. Só energia: a água não tem dados do estado inteiro.</p>
      <div className="mt-5 flex flex-wrap gap-2">
        <select aria-label="Período" className={campo} value={dias} onChange={e => setDias(Number(e.target.value))}>{[7, 30, 90].map(n => <option key={n} value={n}>Últimos {n} dias</option>)}</select>
        {d?.disponivel && <>
          <select aria-label="Ordenar por" className={campo} value={ordem} onChange={e => setOrdem(e.target.value as typeof ordem)}>{Object.entries(ORDENS).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
          <input type="search" aria-label="Buscar município" placeholder="Buscar município" className={campo} value={filtro} onChange={e => setFiltro(e.target.value)} />
        </>}
      </div>
      <div className="mt-5 text-sm" aria-live="polite">
        {erro ? <p role="alert">Não foi possível carregar o ranking. Tente novamente.</p> : !d ? <p>Calculando…</p> : !d.disponivel ? (
          <div className="rounded-xl border border-border bg-card p-5">
            <p className="font-semibold">Ainda não há leitura suficiente para comparar cidades</p>
            <p className="mt-2 leading-relaxed text-muted-foreground">Temos {fmtDuracao(d.monitoradoMs)} de acompanhamento neste período e o mínimo é {fmtDuracao(d.exigidoMs)}. Antes disso, a posição refletiria o acaso, não o serviço.</p>
            <progress className="mt-4 h-2 w-full max-w-md accent-blue-600" aria-label="Leitura acumulada" max={d.exigidoMs} value={d.monitoradoMs} />
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full text-left tabular-nums">
              <caption className="sr-only">Municípios por {ORDENS[ordem].toLowerCase()}, últimos {dias} dias</caption>
              <thead className="text-xs text-muted-foreground"><tr>
                <th scope="col" className="px-4 py-3 font-medium">Posição</th><th scope="col" className="px-4 py-3 font-medium">Município</th><th scope="col" className="px-4 py-3 font-medium">Horas de consumidor por mil habitantes</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Interrupções</th><th scope="col" className="px-4 py-3 text-right font-medium">Programadas</th>
              </tr></thead>
              <tbody>
                {cidades.map(c => (
                  <tr key={c.slug} className="border-t border-border">
                    <td className="px-4 py-2 text-muted-foreground">{c.posicao}º</td>
                    <th scope="row" className="px-4 py-2 font-medium"><a href={`/${c.slug}`} onClick={aoNavegar} className="text-blue-700 hover:underline dark:text-blue-300">{c.nome}</a></th>
                    <td className="px-4 py-2"><span className="flex items-center gap-2"><span className="w-14 text-right">{c.indice.toLocaleString("pt-BR")}</span><span aria-hidden="true" className="h-2.5 w-24 sm:w-40"><span className="block h-full rounded-r-sm" style={{ width: `${(c.indice / maximo) * 100}%`, background: "var(--energia)" }} /></span></span></td>
                    <td className="px-4 py-2 text-right">{fmtNumero(c.interrupcoes)}</td><td className="px-4 py-2 text-right">{fmtNumero(c.programadas)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <section aria-labelledby="metodo" className="mt-8 max-w-3xl text-sm leading-relaxed">
        <h2 id="metodo" className="text-lg font-semibold">Como calculamos</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-muted-foreground">
          <li>Lemos a lista pública de interrupções da Copel a cada 2 minutos e guardamos o início e o fim de cada uma.</li>
          <li>Multiplicamos a duração dentro do período pelo maior número de consumidores informado, somamos por município e dividimos por mil habitantes do Censo 2022 do IBGE.</li>
          <li>Usar o maior número de consumidores tende a aumentar o resultado, porque parte deles volta antes do fim.</li>
          <li>Ficam de fora sete cidades em que a maioria não é cliente da Copel: Campo Largo, Guarapuava, Rio Negro, Coronel Vivida, Jacarezinho, Ribeirão Claro e Barra do Jacaré.</li>
          <li>Interrupções programadas entram na conta e aparecem também em coluna própria.</li>
          <li>Só publicamos com pelo menos 7 dias de leitura e 80% do período acompanhado.</li>
          <li>Este não é um indicador oficial de continuidade, como o DEC e o FEC da Aneel, e não deve ser comparado com eles.</li>
        </ul>
      </section>
    </article>
  );
}
