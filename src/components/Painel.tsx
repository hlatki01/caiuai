import { useEffect, useState, type ReactNode } from "react";
import { ArrowRight, Droplets, Radar, Users, Zap } from "lucide-react";
import { buscarPainel, type DadosPainel } from "@/lib/api";
import { contar, fmtHoraCurta, fmtNumero, tituloBairro } from "@/lib/format";
import { aoNavegar } from "@/lib/rota";

const SERVICO = { energia: "energia", agua: "água", internet: "internet" } as const;

function Bloco({ icone, titulo, valor, texto, nota }: { icone: ReactNode; titulo: string; valor: string; texto: string; nota: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="flex items-center gap-2 text-sm font-medium text-muted-foreground">{icone}{titulo}</p>
      <p className="mt-2 text-3xl font-semibold tracking-tight">{valor}</p>
      <p className="mt-1 text-sm">{texto}</p>
      <p className="mt-2 text-xs text-muted-foreground">{nota}</p>
    </div>
  );
}

/** Situação do estado agora. Fonte fora do ar aparece como "Sem dados", e a água não vira um "0" que pareça valer para o Paraná inteiro. */
export function Painel() {
  const [d, setD] = useState<DadosPainel | null>(null);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    const ler = () => { if (document.visibilityState === "visible") buscarPainel().then(r => { setD(r); setErro(false); }).catch(() => setErro(true)); };
    ler();
    const id = setInterval(ler, 60_000);
    return () => clearInterval(id);
  }, []);
  if (erro && !d) return <p className="mx-auto max-w-6xl px-4 pb-6 text-sm text-muted-foreground sm:px-8">Não foi possível carregar a situação do estado agora.</p>;
  const lida = (em: string | null, atual: boolean) => (em ? `${atual ? "Lido" : "Desatualizado: última leitura"} às ${fmtHoraCurta(em)}` : "Aguardando leitura");
  const { energia: e, agua: a } = d ?? {};
  return (
    <section aria-labelledby="titulo-painel" className="mx-auto w-full max-w-6xl px-4 pb-8 sm:px-8">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 id="titulo-painel" className="text-lg font-semibold tracking-tight">Paraná agora</h2>
        <a href="/mapa" onClick={aoNavegar} className="inline-flex min-h-8 items-center gap-1 text-sm font-medium text-blue-700 hover:underline dark:text-blue-300">Abrir mapa <ArrowRight size={15} /></a>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {!d ? [0, 1, 2].map(i => <div key={i} className="skeleton h-37" />) : <>
          <Bloco icone={<Zap size={16} style={{ color: "var(--energia)" }} />} titulo="Energia · Copel" valor={e!.ok ? fmtNumero(e!.consumidores) : "Sem dados"}
            texto={!e!.ok ? "A Copel ainda não respondeu" : !e!.interrupcoes ? "Nenhuma interrupção registrada" : `${e!.consumidores === 1 ? "consumidor" : "consumidores"} sem energia, em ${contar(e!.interrupcoes, "interrupção", "interrupções")} de ${contar(e!.municipios, "município", "municípios")}`} nota={lida(e!.atualizadoEm, e!.atual)} />
          <Bloco icone={<Droplets size={16} style={{ color: "var(--agua)" }} />} titulo="Água · Sanepar" valor={!a!.atualizadoEm || !a!.enderecos ? "Sem dados" : a!.interrupcoes ? fmtNumero(a!.interrupcoes) : "Nenhuma"}
            texto={!a!.enderecos ? "Nenhum endereço acompanhado ainda" : `${a!.atualizadoEm && a!.interrupcoes < 2 ? "interrupção" : "interrupções"} ${a!.enderecos === 1 ? "no único endereço acompanhado" : `nos ${fmtNumero(a!.enderecos)} endereços acompanhados`}${a!.programadas ? `, mais ${contar(a!.programadas, "programada", "programadas")}` : ""}`}
            nota={`${lida(a!.atualizadoEm, a!.atual)}. A Sanepar não informa o estado inteiro.`} />
          <Bloco icone={<Users size={16} />} titulo="Comunidade" valor={d.relatos24h ? fmtNumero(d.relatos24h) : "Nenhum"} texto={`${d.relatos24h < 2 ? "relato" : "relatos"} de moradores em 24 horas`} nota="Ainda sem confirmação oficial" />
        </>}
      </div>
      {!!d?.radar.length && (
        <div className="mt-3 rounded-xl border border-amber-500/40 bg-amber-500/[0.08] p-4 text-sm">
          <p className="flex items-center gap-2 font-semibold"><Radar size={16} /> Muitos relatos ao mesmo tempo</p>
          <ul className="mt-2 space-y-1">
            {d.radar.slice(0, 5).map(r => (
              <li key={r.id}><strong className="font-medium">{tituloBairro(r.bairro)}, {r.municipio}</strong>: {r.pessoas} pessoas sem {SERVICO[r.servico]}{r.operadora && ` (${r.operadora})`}, desde {fmtHoraCurta(r.inicio)}. {r.confirmado ? "Confirmado pela fonte oficial." : "Sem confirmação oficial."}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
