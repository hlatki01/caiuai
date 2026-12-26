import { useState } from "react";

type Ponto = { rotulo: string; nome?: string; valor: number };

/** Barras de uma única série, com valor ao passar o mouse e tabela para quem não usa o gráfico. */
export function Barras({ titulo, dados, cor, unidade }: { titulo: string; dados: Ponto[]; cor: string; unidade: [string, string] }) {
  const [ativo, setAtivo] = useState<number | null>(null);
  const maximo = Math.max(1, ...dados.map(d => d.valor));
  const passo = Math.ceil(dados.length / 8);
  const contar = (n: number) => `${n} ${n === 1 ? unidade[0] : unidade[1]}`;
  return (
    <figure className="min-w-0">
      <figcaption className="text-sm font-semibold">{titulo}</figcaption>
      <div className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-2" aria-hidden="true" onMouseLeave={() => setAtivo(null)}>
        <div className="flex h-28 flex-col justify-between text-right text-[11px] leading-none text-muted-foreground tabular-nums"><span>{maximo}</span><span>0</span></div>
        <div className="relative flex h-28 items-end gap-0.5 border-t border-b border-border">
          {dados.map((d, i) => (
            <div key={i} className="flex h-full min-w-0 flex-1 items-end justify-center" onMouseEnter={() => setAtivo(i)} onClick={() => setAtivo(i)}>
              <div className="w-full max-w-6 rounded-t-sm" style={{ height: `${(d.valor / maximo) * 100}%`, background: cor, opacity: ativo === null || ativo === i ? 1 : 0.55 }} />
            </div>
          ))}
          {ativo !== null && (
            <div className="pointer-events-none absolute bottom-full z-10 mb-1 -translate-x-1/2 rounded-md border border-border bg-popover px-2 py-1 text-xs whitespace-nowrap shadow-md"
              style={{ left: `clamp(3.5rem, ${((ativo + 0.5) / dados.length) * 100}%, calc(100% - 3.5rem))` }}>
              <strong>{contar(dados[ativo].valor)}</strong> · {dados[ativo].nome ?? dados[ativo].rotulo}
            </div>
          )}
        </div>
        <div className="col-start-2 mt-1 flex gap-0.5 text-[11px] text-muted-foreground">
          {dados.map((d, i) => <span key={i} className="min-w-0 flex-1 text-center whitespace-nowrap">{i % passo === 0 ? d.rotulo : ""}</span>)}
        </div>
      </div>
      <details className="mt-2 text-xs">
        <summary className="cursor-pointer text-muted-foreground">Ver em tabela</summary>
        <table className="mt-2 w-full text-left tabular-nums">
          <caption className="sr-only">{titulo}</caption>
          <tbody>{dados.map((d, i) => <tr key={i} className="border-t border-border"><th scope="row" className="py-1 font-normal">{d.nome ?? d.rotulo}</th><td className="py-1 text-right">{contar(d.valor)}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  );
}
