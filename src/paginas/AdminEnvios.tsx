import { Barras } from "@/components/Barras";
import { fmtDuracao, fmtHoraIso, fmtNumero } from "@/lib/format";
import { CANAIS, Cartao, COR, Lista, Periodos, PERIODOS, pontos, porcento, Quadro, variacao } from "./AdminAcessos";

type Totais = { enviados: number; falhas: number; dispensados: number; espera_ms: number | null };
type Item = { nome: string; valor: number };
export type Envios = {
  dias: number; desde: string | null; total: Totais; anterior: Totais | null;
  serie: { em: string; total: number; email: number; whatsapp: number; push: number }[];
  canais: { canal: string; enviados: number; confirmados: number; falhas: number; espera_ms: number | null }[];
  tipos: Item[]; cidades: Item[]; motivos: Item[];
  ultimos: { id: number; titulo: string; status: string; enviado_em: string; espera_ms: number; canal: string; municipio: string }[];
  fila: { total: number; no_horario: number }; ativos: { avisos: number; locais: number };
};

const TIPOS: Record<string, string> = { falta_energia: "Falta de energia", falta_agua: "Falta de água", falta_internet: "Falha de internet", normalizado: "Situação normalizada", previsao: "Mudança na previsão",
  programada: "Manutenção programada", agravamento: "Interrupção maior", comunidade: "Relatos de vizinhos", resumo: "Resumo" };
const ENVIOS: [string, string] = ["envio", "envios"];
const espera = (ms: number | null) => (ms === null ? "Sem dados" : ms < 60_000 ? `${(ms / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} s` : fmtDuracao(ms));

export function PainelDeEnvios({ d, dias, setDias }: { d: Envios | null; dias: number; setDias: (n: number) => void }) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <Periodos opcoes={PERIODOS.filter(([n]) => n <= 90)} dias={Math.min(dias, 90)} setDias={setDias} />
        {d && <p className="text-muted-foreground"><strong className="text-foreground">{fmtNumero(d.ativos.avisos)}</strong> avisos ativos em <strong className="text-foreground">{fmtNumero(d.ativos.locais)}</strong> locais</p>}
      </div>
      {!d ? <p className="text-sm">Carregando…</p> : !d.desde ? <Cartao><p className="text-sm">Nenhum aviso foi gerado ainda. Os gráficos aparecem com a primeira mudança em um local acompanhado.</p></Cartao> : <Numeros d={d} />}
    </div>
  );
}

function Numeros({ d }: { d: Envios }) {
  const { total: t, anterior: a } = d;
  const push = d.canais.find(c => c.canal === "push");
  const numeros: [string, string, string][] = [
    ["Avisos enviados", fmtNumero(t.enviados), variacao(t.enviados, a?.enviados)],
    ["Falhas", fmtNumero(t.falhas), variacao(t.falhas, a?.falhas)],
    ["Tempo até enviar", espera(t.espera_ms), "Mediana, com horário silencioso e intervalo"],
    ["Na fila agora", fmtNumero(d.fila.total), d.fila.no_horario ? `${fmtNumero(d.fila.no_horario)} esperando o horário escolhido` : "Nenhum esperando horário"],
    ["Confirmados no aparelho", push ? porcento(push.confirmados, push.enviados) : "Sem dados", "Só a notificação informa"],
    ["Dispensados", fmtNumero(t.dispensados), "Deixaram de valer antes do envio"],
  ];
  const serie = (campo: "total" | "email" | "whatsapp" | "push") => pontos(d.dias, d.serie, s => s[campo]);
  return (
    <>
      <p className="text-xs text-muted-foreground">Primeiro aviso em {fmtHoraIso(d.desde)}. Os testes da administração não entram. Atualiza a cada minuto.</p>
      <dl className="grid grid-cols-2 gap-3 text-sm lg:grid-cols-3">
        {numeros.map(([nome, valor, nota]) => (
          <div key={nome} className="rounded-xl border border-border bg-card p-4">
            <dt className="text-xs text-muted-foreground">{nome}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{valor}</dd>
            <dd className="mt-1 text-xs text-muted-foreground">{nota}</dd>
          </div>
        ))}
      </dl>
      <Cartao><Barras titulo={`Envios por ${{ 1: "hora", 90: "semana" }[d.dias] ?? "dia"}`} cor={COR} unidade={ENVIOS} dados={serie("total")} /></Cartao>
      <div className="grid items-start gap-4 lg:grid-cols-3">
        {(["email", "whatsapp", "push"] as const).map(c => <Cartao key={c}><Barras titulo={CANAIS[c]} cor={COR} unidade={ENVIOS} dados={serie(c)} /></Cartao>)}
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-3">
        <Lista titulo="Por tipo de aviso" unidade={ENVIOS} vazio="Nenhum envio neste período." itens={d.tipos.map(x => ({ ...x, nome: TIPOS[x.nome] ?? x.nome }))} />
        <Lista titulo="Por cidade" unidade={ENVIOS} vazio="Nenhum envio neste período." itens={d.cidades} />
        <Lista titulo="Por que não saiu" unidade={["aviso", "avisos"]} vazio="Nenhum aviso falhou ou foi dispensado." itens={d.motivos} />
      </div>
      <Quadro titulo="Entrega por canal" colunas={["Canal", "Enviados", "Confirmados no aparelho", "Falharam", "Tempo até enviar"]} vazio="Nenhum aviso no período."
        linhas={d.canais.map(c => ({ chave: c.canal, celulas: [CANAIS[c.canal], fmtNumero(c.enviados), c.canal === "push" ? `${fmtNumero(c.confirmados)} · ${porcento(c.confirmados, c.enviados)}` : "Não informado pelo canal", fmtNumero(c.falhas), espera(c.espera_ms)] }))} />
      <Quadro titulo="Últimos envios" colunas={["Aviso", "Cidade", "Canal", "Enviado", "Espera"]} vazio="Nenhum envio no período."
        linhas={d.ultimos.map(u => ({ chave: u.id, celulas: [u.titulo, u.municipio, `${CANAIS[u.canal]}${u.status === "entregue" ? " · confirmado" : ""}`, fmtHoraIso(u.enviado_em), espera(u.espera_ms)] }))} />
    </>
  );
}
