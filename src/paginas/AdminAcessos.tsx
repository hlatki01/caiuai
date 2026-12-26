import type { ReactNode } from "react";
import { Barras } from "@/components/Barras";
import { contar, fmtHoraIso, fmtNumero } from "@/lib/format";
import { aoNavegar, slugDe } from "@/lib/rota";

type Totais = { visitantes: number; paginas: number; consultas: number; consultaram: number; inscricoes: number; relatos: number };
type Item = { nome: string; visitantes: number; total: number };
const porVisitante = (i: Item) => ({ nome: i.nome, valor: i.visitantes });
export type Acessos = {
  dias: number; desde: string | null; online: number; total: Totais; anterior: Totais | null;
  serie: { em: string; visitantes: number; paginas: number; consultas: number }[]; porHora: number[]; porSemana: number[];
  paginas: Item[]; origens: Item[]; aparelhos: Item[];
  cidades: { nome: string; visitantes: number; consultas: number; avisos: number }[];
  canais: { nome: string; total: number }[];
};

export const PERIODOS = [[1, "24 horas"], [7, "7 dias"], [30, "30 dias"], [90, "90 dias"], [365, "12 meses"]] as const;
const PAGINAS: Record<string, string> = { inicio: "Consulta", mapa: "Mapa do Paraná", ranking: "Ranking", cidade: "Páginas de cidade", bairro: "Páginas de bairro", privacidade: "Privacidade", termos: "Termos" };
export const CANAIS: Record<string, string> = { email: "E-mail", whatsapp: "WhatsApp", push: "Notificação" };
const SEMANA = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
export const COR = "#2563eb";
const VISITANTES: [string, string] = ["visitante", "visitantes"];
const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
export const porcento = (parte: number, todo: number) => (todo ? `${Math.round((parte / todo) * 100)}%` : "sem dados");

export function Cartao({ titulo, children, largo }: { titulo?: string; children: ReactNode; largo?: boolean }) {
  return (
    <section className={`min-w-0 rounded-xl border border-border bg-card p-4 ${largo ? "lg:col-span-2" : ""}`}>
      {titulo && <h2 className="mb-3 text-sm font-semibold">{titulo}</h2>}
      {children}
    </section>
  );
}

/** Lista com barra proporcional: o número fica sempre escrito ao lado. */
export function Lista({ titulo, itens, unidade, vazio }: { titulo: string; itens: { nome: string; valor: number }[]; unidade: [string, string]; vazio: string }) {
  const maior = Math.max(1, ...itens.map(i => i.valor));
  return (
    <Cartao titulo={titulo}>
      {!itens.length ? <p className="text-sm text-muted-foreground">{vazio}</p> : (
        <ul className="space-y-2.5 text-sm">
          {itens.map(i => (
            <li key={i.nome}>
              <span className="flex justify-between gap-3"><span className="min-w-0 break-words">{i.nome}</span><span className="shrink-0 tabular-nums">{contar(i.valor, ...unidade)}</span></span>
              <span aria-hidden="true" className="mt-1 block h-2 rounded-r-sm" style={{ width: `${(i.valor / maior) * 100}%`, background: COR }} />
            </li>
          ))}
        </ul>
      )}
    </Cartao>
  );
}

export function variacao(atual: number, antes: number | undefined) {
  if (antes === undefined) return "Sem período anterior para comparar";
  if (atual === antes) return "Igual ao período anterior";
  return `${fmtNumero(Math.abs(atual - antes))} a ${atual > antes ? "mais" : "menos"} que no período anterior`;
}

/** Só afirma o melhor quando há um primeiro lugar isolado. */
function lider<T>(itens: T[], valor: (i: T) => number): T | null {
  const [a, b] = [...itens].sort((x, y) => valor(y) - valor(x));
  return a !== undefined && valor(a) > 0 && (b === undefined || valor(a) > valor(b)) ? a : null;
}

export function Periodos({ opcoes, dias, setDias }: { opcoes: readonly (readonly [number, string])[]; dias: number; setDias: (n: number) => void }) {
  return (
    <div role="group" aria-label="Período" className="flex flex-wrap rounded-lg border border-border bg-card p-1">
      {opcoes.map(([n, t]) => <button key={n} type="button" aria-pressed={n === dias} onClick={() => setDias(n)} className="cursor-pointer rounded-md px-3 py-1.5 aria-pressed:bg-blue-700 aria-pressed:text-white">{t}</button>)}
    </div>
  );
}

/** Tabela de números: a primeira coluna nomeia a linha, as outras ficam à direita. */
export function Quadro({ titulo, colunas, linhas, vazio }: { titulo: string; colunas: string[]; linhas: { chave: string | number; celulas: ReactNode[] }[]; vazio: string }) {
  return (
    <div role="region" aria-label={titulo} tabIndex={0} className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full text-left text-sm whitespace-nowrap tabular-nums">
        <caption className="px-4 py-3 text-left font-semibold">{titulo}</caption>
        <thead className="text-xs text-muted-foreground"><tr className="border-t border-border">{colunas.map((c, i) => <th key={c} scope="col" className={`px-4 py-2 font-medium ${i ? "text-right" : ""}`}>{c}</th>)}</tr></thead>
        <tbody>
          {linhas.map(({ chave, celulas: [nome, ...resto] }) => <tr key={chave} className="border-t border-border"><th scope="row" className="px-4 py-2 font-medium">{nome}</th>{resto.map((c, i) => <td key={i} className="px-4 py-2 text-right">{c}</td>)}</tr>)}
          {!linhas.length && <tr className="border-t border-border"><td colSpan={colunas.length} className="px-4 py-4 text-muted-foreground">{vazio}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

/** Pontos do gráfico, com o rótulo de acordo com o período. */
export function pontos<T extends { em: string }>(dias: number, serie: T[], valor: (s: T) => number) {
  return serie.map(s => {
    const [dia, hora] = s.em.split("T");
    const [ano, mes, n] = dia.split("-");
    const data = `${n}/${mes}`;
    const [rotulo, nome] = dias === 1 ? [`${Number(hora.slice(0, 2))}h`, `${data} às ${Number(hora.slice(0, 2))}h`]
      : dias === 90 ? [data, `semana de ${data}`] : dias === 365 ? [`${mes}/${ano.slice(2)}`, `${mes}/${ano}`] : [data, data];
    return { rotulo, nome, valor: valor(s) };
  });
}

export function PainelDeAcessos({ d, dias, setDias }: { d: Acessos | null; dias: number; setDias: (n: number) => void }) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <Periodos opcoes={PERIODOS} dias={dias} setDias={setDias} />
        {d && <p className="text-muted-foreground"><strong className="text-foreground">{fmtNumero(d.online)}</strong> no site nos últimos 5 minutos</p>}
      </div>
      {!d ? <p className="text-sm">Carregando…</p> : !d.desde ? <Cartao><p className="text-sm">Ainda não há visitas registradas. A contagem começou agora: os gráficos aparecem com as primeiras visitas.</p></Cartao> : <Numeros d={d} />}
    </div>
  );
}

function Numeros({ d }: { d: Acessos }) {
  const { total: t, anterior: a } = d;
  const paginas = d.paginas.map(p => ({ ...p, nome: PAGINAS[p.nome] ?? p.nome }));
  const origens = d.origens.map(o => ({ ...o, nome: o.nome || "Direto, aplicativo ou mensagem" }));
  const aparelhos = d.aparelhos.map(x => ({ ...x, nome: maiuscula(x.nome) }));
  const horas = d.porHora.map((valor, i) => ({ rotulo: `${i}h`, nome: `Das ${i}h às ${(i + 1) % 24}h`, valor }));
  const semana = d.porSemana.map((valor, i) => ({ rotulo: SEMANA[i].slice(0, 3), nome: SEMANA[i], valor }));
  const serie = (campo: "visitantes" | "paginas" | "consultas") => pontos(d.dias, d.serie, s => s[campo]);
  const cidade = lider(d.cidades, c => c.visitantes);
  const destaques = [
    ["Cidade com mais visitantes", cidade?.nome], ["Cidade com mais avisos ativos", lider(d.cidades, c => c.avisos)?.nome],
    ["Página mais vista", lider(paginas, p => p.visitantes)?.nome], ["De onde mais chegam", lider(origens, o => o.visitantes)?.nome],
    ["Horário mais movimentado", lider(horas, h => h.valor)?.nome], ["Aparelho mais usado", lider(aparelhos, x => x.visitantes)?.nome],
  ];
  const funil = [["Abriram o site", t.visitantes], ["Consultaram um endereço", t.consultaram]] as const;
  return (
    <>
      <p className="text-xs text-muted-foreground">Contando desde {fmtHoraIso(d.desde)}. A mesma pessoa conta uma vez por dia. Robôs conhecidos ficam de fora.</p>
      <dl className="grid grid-cols-2 gap-3 text-sm lg:grid-cols-3">
        {([["Visitantes", "visitantes"], ["Páginas vistas", "paginas"], ["Consultas de endereço", "consultas"], ["Canais de aviso confirmados", "inscricoes"], ["Relatos de moradores", "relatos"]] as const).map(([nome, k]) => (
          <div key={k} className="rounded-xl border border-border bg-card p-4">
            <dt className="text-xs text-muted-foreground">{nome}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{fmtNumero(t[k])}</dd>
            <dd className="mt-1 text-xs text-muted-foreground">{variacao(t[k], a?.[k])}</dd>
          </div>
        ))}
        <div className="rounded-xl border border-border bg-card p-4">
          <dt className="text-xs text-muted-foreground">Páginas por visitante</dt>
          <dd className="mt-1 text-2xl font-semibold tabular-nums">{t.visitantes ? (t.paginas / t.visitantes).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) : "Sem dados"}</dd>
        </div>
      </dl>
      <Cartao titulo="Onde está melhor">
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {destaques.map(([k, v]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="mt-0.5 font-semibold">{v ?? "Empate ou sem dados"}</dd></div>)}
        </dl>
      </Cartao>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Cartao largo><Barras titulo={`Visitantes por ${{ 1: "hora", 90: "semana", 365: "mês" }[d.dias] ?? "dia"}`} cor={COR} unidade={VISITANTES} dados={serie("visitantes")} /></Cartao>
        <Cartao><Barras titulo="Páginas vistas" cor={COR} unidade={["página", "páginas"]} dados={serie("paginas")} /></Cartao>
        <Cartao><Barras titulo="Consultas de endereço" cor={COR} unidade={["consulta", "consultas"]} dados={serie("consultas")} /></Cartao>
        <Cartao><Barras titulo="Páginas vistas por horário" cor={COR} unidade={["página", "páginas"]} dados={horas} /></Cartao>
        <Cartao><Barras titulo="Páginas vistas por dia da semana" cor={COR} unidade={["página", "páginas"]} dados={semana} /></Cartao>
        <Lista titulo="Páginas" unidade={VISITANTES} vazio="Nenhuma visita neste período." itens={paginas.map(porVisitante)} />
        <Lista titulo="De onde chegam" unidade={VISITANTES} vazio="Nenhuma visita neste período." itens={origens.map(porVisitante)} />
        <Lista titulo="Aparelhos" unidade={VISITANTES} vazio="Nenhuma visita neste período." itens={aparelhos.map(porVisitante)} />
        <Cartao titulo="Do acesso à consulta">
          <ul className="space-y-2.5 text-sm">
            {funil.map(([nome, n]) => (
              <li key={nome}>
                <span className="flex justify-between gap-3"><span>{nome}</span><span className="tabular-nums">{fmtNumero(n)} · {porcento(n, t.visitantes)}</span></span>
                <span aria-hidden="true" className="mt-1 block h-2 rounded-r-sm" style={{ width: `${t.visitantes ? (n / t.visitantes) * 100 : 0}%`, background: COR }} />
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm">{t.inscricoes ? `Avisos confirmados no período: ${d.canais.map(c => `${CANAIS[c.nome]} ${fmtNumero(c.total)}`).join(", ")}.` : "Nenhum aviso confirmado no período."}</p>
        </Cartao>
      </div>
      <Quadro titulo="Cidades: visitas, consultas e avisos ativos hoje" colunas={["Cidade", "Visitantes", "Consultas", "Avisos ativos"]} vazio="Nenhuma cidade visitada ou com aviso ainda."
        linhas={d.cidades.map(c => ({ chave: c.nome, celulas: [<a href={`/${slugDe(c.nome)}`} onClick={aoNavegar} className="text-blue-700 hover:underline dark:text-blue-300">{c.nome}</a>, ...[c.visitantes, c.consultas, c.avisos].map(fmtNumero)] }))} />
    </>
  );
}
