import { useEffect, useState } from "react";
import { Bell, Droplets, MapPin, Search, Wifi, Zap } from "lucide-react";
import { Andamento, LinhaDoTempo } from "@/components/Andamento";
import { FonteInternet } from "@/components/FonteInternet";
import { Button } from "@/components/ui/button";
import { buscarCidade, type DadosCidade } from "@/lib/api";
import { contar, fmtDuracao, fmtHoraCurta, fmtHoraIso, fmtNumero, tituloBairro } from "@/lib/format";
import { enderecoDaSelecao } from "@/lib/locais";
import { aoNavegar, ir } from "@/lib/rota";

type Servico = "energia" | "agua" | "internet";
const TITULOS: Record<Servico, string> = { energia: "Falta de energia em", agua: "Falta de água em", internet: "Internet fora do ar em" };
const link = "font-medium text-blue-700 hover:underline dark:text-blue-300";

function Energia({ d }: { d: DadosCidade }) {
  const { energia: e } = d;
  const [todas, setTodas] = useState(false);
  const agora = e.abertas.filter(o => !o.programada);
  const programadas = e.abertas.length - agora.length;
  const nome = e.empresa?.nome ?? "Copel";
  const semDados = e.empresa && !e.empresa.lida;
  return (
    <section aria-labelledby="energia" className="rounded-xl border border-border bg-card p-5">
      <h2 id="energia" className="flex items-center gap-2 text-lg font-semibold"><Zap size={18} style={{ color: "var(--energia)" }} /> Energia</h2>
      {semDados && <p className="mt-3 text-sm"><strong className="font-medium">Sem dados da {nome}</strong>, que atende a maioria dos moradores de {d.municipio}. Falta de energia: {e.empresa!.telefone}.{e.abertas.length > 0 && " Abaixo, só o que a Copel informa."}</p>}
      {semDados && !e.abertas.length ? null : !e.ok ? <p className="mt-3 text-sm font-medium">A {nome} ainda não respondeu. Isto não quer dizer que a energia está normal.</p> : <>
        <p className="mt-3 text-sm">
          {agora.length ? <><strong>{contar(agora.length, "interrupção", "interrupções")}</strong> em andamento, com {contar(agora.reduce((t, o) => t + o.consumidores, 0), "consumidor afetado", "consumidores afetados")}.</> : `Nenhuma interrupção em andamento registrada pela ${semDados ? "Copel" : nome}.`}
          {programadas > 0 && ` ${contar(programadas, "programada", "programadas")}.`}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">{e.atual ? `${semDados ? "Copel" : nome} lida` : "Dados desatualizados, última leitura"} às {fmtHoraCurta(e.atualizadoEm)}</p>
        {e.ressalva && <p className="mt-2 text-sm">{e.ressalva}</p>}
        {e.abertas.length > 0 && (
          <ul className="mt-4 divide-y divide-border rounded-xl border border-border text-sm">
            {e.abertas.slice(0, todas ? undefined : 8).map(o => (
              <li key={o.id} className="space-y-1.5 px-4 py-3">
                <p>{o.slug ? <a className={link} href={`/${d.slug}/${o.slug}`} onClick={aoNavegar}>{tituloBairro(o.bairro)}</a> : <span className="font-medium">{tituloBairro(o.bairro)}</span>} <span className="text-muted-foreground">· {contar(o.consumidores, "consumidor", "consumidores")}{o.programada && " · programada"}</span></p>
                <Andamento inicio={o.inicio} previsao={o.previsao} />
                <LinhaDoTempo id={o.id} />
              </li>
            ))}
          </ul>
        )}
        {!todas && e.abertas.length > 8 && <Button type="button" variant="ghost" className="mt-2" onClick={() => setTodas(true)}>Ver todas as {e.abertas.length}</Button>}
      </>}
    </section>
  );
}

export function PaginaLocal({ servico, cidade, bairro }: { servico?: Servico; cidade: string; bairro?: string }) {
  const [d, setD] = useState<DadosCidade | null>(null);
  const [erro, setErro] = useState("");
  const [filtro, setFiltro] = useState("");
  useEffect(() => {
    const ctrl = new AbortController();
    const ler = () => { if (document.visibilityState === "visible") buscarCidade(cidade, bairro, ctrl.signal).then(r => { setD(r); setErro(""); }).catch(e => { if (!ctrl.signal.aborted) setErro((e as Error).message); }); };
    setD(null);
    ler();
    const id = setInterval(ler, 120_000);
    return () => { ctrl.abort(); clearInterval(id); };
  }, [cidade, bairro]);

  const onde = d && (d.bairro ? `${tituloBairro(d.bairro.nome)}, ${d.municipio}` : d.municipio);
  const h1 = onde && (servico ? `${TITULOS[servico]} ${onde}` : `Energia e água em ${onde}`);
  useEffect(() => { if (h1) document.title = `${h1} agora | CaiuAI`; }, [h1]);

  if (erro && !d) return (
    <section className="mx-auto max-w-3xl px-4 py-14 text-center">
      <h1 className="text-2xl font-semibold">Não encontramos esta página</h1>
      <p className="mt-2 text-muted-foreground">{erro}</p>
      <Button asChild className="mt-5"><a href="/" onClick={aoNavegar}>Consultar um endereço</a></Button>
    </section>
  );
  if (!d) return <section className="mx-auto max-w-6xl space-y-4 px-4 py-8 sm:px-8" aria-busy="true"><div className="skeleton h-10 w-2/3" /><div className="skeleton h-60" /></section>;
  const bairros = d.bairros.filter(b => tituloBairro(b.nome).toLowerCase().includes(filtro.trim().toLowerCase()));
  const internet = d.radar.filter(r => r.servico === "internet");

  return (
    <article className="mx-auto w-full max-w-6xl px-4 py-7 sm:px-8">
      <nav aria-label="Você está em" className="text-sm text-muted-foreground">
        <a href="/" onClick={aoNavegar} className={link}>Início</a>{d.bairro && <> / <a href={`/${d.slug}`} onClick={aoNavegar} className={link}>{d.municipio}</a></>} / <span aria-current="page">{d.bairro ? tituloBairro(d.bairro.nome) : d.municipio}</span>
      </nav>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">{h1}</h1>
      <div className="mt-4 flex flex-wrap gap-2">
        {d.bairro
          ? <Button type="button" onClick={() => ir(enderecoDaSelecao({ municipio: d.municipio, rua: tituloBairro(d.bairro!.nome), tipo: "bairro", bairro: d.bairro!.nome, pontos: [d.bairro!.ponto] }))}><Bell /> Consultar e receber avisos</Button>
          : <Button type="button" onClick={() => { ir("/"); requestAnimationFrame(() => document.getElementById("local")?.focus()); }}><Search /> Consultar minha rua</Button>}
        <Button asChild variant="outline"><a href="/mapa" onClick={aoNavegar}><MapPin /> Ver no mapa</a></Button>
      </div>

      <div className="mt-6 grid items-start gap-4 lg:grid-cols-[3fr_2fr]">
        {(!servico || servico === "energia") && <Energia d={d} />}
        <div className="space-y-4">
          {(!servico || servico === "agua") && (
            <section aria-labelledby="agua" className="rounded-xl border border-border bg-card p-5 text-sm">
              <h2 id="agua" className="flex items-center gap-2 text-lg font-semibold"><Droplets size={18} style={{ color: "var(--agua)" }} /> Água</h2>
              {d.agua.length > 0 && <ul className="mt-3 space-y-3">{d.agua.map((a, i) => <li key={i}><p><span className="font-medium">{tituloBairro(a.bairro)}</span>{a.situacao === 1 && <span className="text-muted-foreground"> · programada para {fmtHoraIso(a.inicio)}</span>}</p><Andamento inicio={a.inicio} previsao={a.previsao} /></li>)}</ul>}
              <p className="mt-3 leading-relaxed text-muted-foreground">{d.aguaRessalva && !d.agua.length ? `${d.aguaRessalva} Isto não quer dizer que está normal.` : d.aguaEm ? `${d.agua.length ? "" : "Nenhuma interrupção registrada pela Sanepar. "}Leitura às ${fmtHoraCurta(d.aguaEm)}. Não vale para quem recebe água de serviço municipal.` : `Ainda não lemos a água de ${d.municipio}. Isto não quer dizer que está normal.`}</p>
            </section>
          )}
          {(!servico || servico === "internet") && (
            <section aria-labelledby="internet" className="rounded-xl border border-border bg-card p-5 text-sm">
              <h2 id="internet" className="flex items-center gap-2 text-lg font-semibold"><Wifi size={18} style={{ color: "var(--internet)" }} /> Internet</h2>
              {internet.length > 0 ? <ul className="mt-3 space-y-1">{internet.map(r => <li key={r.id}><strong>{tituloBairro(r.bairro)}</strong>: {contar(r.pessoas, "pessoa relata", "pessoas relatam")} falha na {r.operadora}, desde {fmtHoraIso(r.inicio)}</li>)}</ul>
                : <p className="mt-3 leading-relaxed">Sem concentração de relatos agora.</p>}
              <p className="mt-2 leading-relaxed text-muted-foreground"><FonteInternet /></p>
            </section>
          )}
          <section aria-labelledby="mes" className="rounded-xl border border-border bg-card p-5 text-sm">
            <h2 id="mes" className="text-lg font-semibold">Energia nos últimos 30 dias</h2>
            {d.mes.monitoradoMs ? <>
              <dl className="mt-3 space-y-2">
                {[["Interrupções registradas", fmtNumero(d.mes.quantidade)], ["Duração média", d.mes.mediaMs === null ? "Sem dado" : fmtDuracao(d.mes.mediaMs)], ["Mais longa", d.mes.maiorMs === null ? "Sem dado" : fmtDuracao(d.mes.maiorMs)], ["Relatos em 24 horas", fmtNumero(d.relatos24h)]]
                  .map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-muted-foreground">{k}</dt><dd className="font-medium">{v}</dd></div>)}
              </dl>
              <p className="mt-3 text-xs text-muted-foreground">Considera os {fmtDuracao(d.mes.monitoradoMs)} acompanhados pelo CaiuAI neste período.</p>
            </> : <p className="mt-3 text-muted-foreground">Sem leitura da {d.energia.empresa?.nome ?? "Copel"} neste período.</p>}
          </section>
        </div>
      </div>

      {d.bairros.length > 0 && (
        <section aria-labelledby="bairros" className="mt-8">
          <h2 id="bairros" className="text-lg font-semibold">Bairros de {d.municipio}</h2>
          {d.bairros.length > 24 && <input type="search" aria-label="Buscar bairro" placeholder="Buscar bairro" value={filtro} onChange={e => setFiltro(e.target.value)} className="mt-3 h-10 w-full max-w-sm rounded-lg border border-border bg-card px-3 text-sm" />}
          <ul className="mt-3 flex flex-wrap gap-2 text-sm">
            {bairros.slice(0, 60).map((b, i) => <li key={`${b.slug}${i}`}><a href={`/${d.slug}/${b.slug}`} onClick={aoNavegar} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 hover:border-blue-400">{tituloBairro(b.nome)}{b.registros > 0 && <span className="text-xs text-muted-foreground" title="Interrupções em 30 dias">{b.registros}</span>}</a></li>)}
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">{bairros.length > 60 ? `Mostrando 60 de ${bairros.length}. Use a busca para achar os demais. ` : ""}O número ao lado é a quantidade de interrupções registradas em 30 dias.</p>
        </section>
      )}
    </article>
  );
}
