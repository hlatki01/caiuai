import type { ReactNode } from "react";
import {
  Bookmark,
  BookmarkCheck,
  CircleAlert,
  CircleCheck,
  Clock,
  Droplets,
  MapPin,
  RefreshCw,
  TriangleAlert,
  Users,
  Zap,
} from "lucide-react";
import { Andamento, LinhaDoTempo } from "@/components/Andamento";
import { AvisosCanais } from "@/components/AvisosCanais";
import { Compartilhar } from "@/components/Compartilhar";
import { Comunidade } from "@/components/Comunidade";
import { HistoricoLocal } from "@/components/HistoricoLocal";
import { Button } from "@/components/ui/button";
import type { Agua, Energia, Interrupcao, Parada, Selecao, Situacao } from "@/lib/api";
import {
  fmtDistancia,
  fmtHoraCurta,
  fmtHoraIso,
  fmtNumero,
  motivoLegivel,
  tituloBairro,
} from "@/lib/format";
import { cn } from "@/lib/utils";

type Tom = "ok" | "alerta" | "atencao" | "neutro";

const TONS: Record<
  Tom, { icone: string; selo: string; bloco: string }> = {
  ok: {

    icone: "border-emerald-600/25 bg-emerald-500/10 text-emerald-700 dark:border-emerald-300/20 dark:bg-emerald-400/10 dark:text-emerald-300",
    selo: "border-emerald-600/30 bg-emerald-500/10 text-emerald-800 dark:border-emerald-300/25 dark:bg-emerald-400/10 dark:text-emerald-200",
    bloco: "border-emerald-600/20 bg-emerald-500/[0.06] dark:border-emerald-300/15 dark:bg-emerald-400/[0.06]",
  },
  alerta: {

    icone: "border-rose-500/25 bg-rose-500/10 text-rose-700 dark:border-rose-300/20 dark:bg-rose-400/10 dark:text-rose-300",
    selo: "border-rose-500/30 bg-rose-500/10 text-rose-800 dark:border-rose-300/25 dark:bg-rose-400/10 dark:text-rose-200",
    bloco: "border-rose-500/20 bg-rose-500/[0.06] dark:border-rose-300/15 dark:bg-rose-400/[0.07]",
  },
  atencao: {

    icone: "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:border-amber-300/20 dark:bg-amber-400/10 dark:text-amber-300",
    selo: "border-amber-500/30 bg-amber-500/10 text-amber-900 dark:border-amber-300/25 dark:bg-amber-400/10 dark:text-amber-100",
    bloco: "border-amber-500/20 bg-amber-500/[0.07] dark:border-amber-300/15 dark:bg-amber-400/[0.07]",
  },
  neutro: {

    icone: "border-border bg-secondary text-foreground/80 dark:border-white/10 dark:bg-white/5 dark:text-slate-300",
    selo: "border-border bg-secondary text-muted-foreground dark:border-white/15 dark:bg-white/5 dark:text-slate-300",
    bloco: "border-border bg-muted/60 dark:border-white/10 dark:bg-white/[0.03]",
  },
};

function Cartao({
  tom,
  fonte,
  titulo,
  selo,
  icone,
  children,
}: {
  tom: Tom;
  fonte: string;
  titulo: string;
  selo: string;
  icone: ReactNode;
  children: ReactNode;
}) {
  const t = TONS[tom];
  return (
    <article className="relative rounded-xl border border-border bg-card p-4 sm:p-5">
      <header className="relative flex items-start gap-3">
        <span className={cn("grid size-9 sm:size-11 shrink-0 place-items-center rounded-xl border", t.icone)}>
          {icone}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-muted-foreground">{fonte}</p>
          <h3 className="mt-0.5 text-base font-semibold leading-snug tracking-tight text-foreground">{titulo}</h3>
        </div>
        <span className={cn("shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-semibold", t.selo)}>
          {selo}
        </span>
      </header>
      <div className="relative mt-4 space-y-3 text-sm text-foreground/80 dark:text-slate-300">{children}</div>
    </article>
  );
}

function Linha({ chave, valor }: { chave: string; valor: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-xl border border-border bg-muted/50 px-3.5 py-2.5 dark:border-white/5 dark:bg-black/20">
      <span className="text-muted-foreground">{chave}</span>
      <span className="text-right font-medium text-foreground dark:text-slate-100">{valor}</span>
    </div>
  );
}

function Esqueleto() {
  return (
    <div className="space-y-2.5" aria-hidden="true">
      <div className="skeleton h-4 w-2/3" />
      <div className="skeleton h-9 w-full" />
      <div className="skeleton h-9 w-full" />
      <div className="skeleton h-9 w-4/5" />
    </div>
  );
}

/* ----------------------------- Energia ------------------------------ */

function CartaoEnergia({ energia, cidade, ehBairro }: { energia: Energia | null; cidade: string; ehBairro?: boolean }) {
  const icone = <Zap className="h-5 w-5" />;
  const empresa = energia?.empresa;
  const nome = empresa?.nome ?? "Copel";
  const fonte = energia ? `Energia · ${nome}` : "Energia";

  if (!energia) {
    return (
      <Cartao tom="neutro" fonte={fonte} titulo="Verificando interrupções" selo="..." icone={icone}>
        <Esqueleto />
      </Cartao>
    );
  }

  if (!energia.ok) {
    return (
      <Cartao tom="neutro" fonte={fonte} titulo="Não foi possível verificar agora" selo="Sem dados" icone={icone}>
        <p className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-3 text-rose-800 dark:border-rose-400/20 dark:text-rose-100">
          {energia.erro ?? `A ${nome} não respondeu. Tente atualizar em instantes.`}
        </p>
      </Cartao>
    );
  }

  const lista = energia.interrupcoes;
  const atualizado = fmtHoraCurta(energia.atualizadoEm);
  const rodape = (
    <p className="text-xs leading-relaxed text-muted-foreground">
      {energia.erro ? <span className="text-amber-700 dark:text-amber-200/90">{energia.erro} </span> : null}
      {energia.ressalva ? <span className="mb-1 block text-sm text-foreground">{energia.ressalva}</span> : null}
      {empresa && !ehBairro ? `Os avisos de energia ainda não funcionam por rua em ${cidade}. ` : ""}Consulta{atualizado ? ` às ${atualizado}` : ""} · Atualização a cada 15 min
    </p>
  );

  const afetando = lista.filter((i) => i.afeta);

  if (empresa && !empresa.lida && !afetando.length) {
    return (
      <Cartao tom="neutro" fonte={fonte} titulo="Não sabemos se há falta de energia aqui" selo="Sem dados" icone={icone}>
        <p>
          Em {cidade}, quase toda a energia é da {empresa.nome}, e ainda não lemos os dados dela. Os avisos de energia só valem para
          quem é cliente da Copel.
        </p>
        <Linha chave={`Atendimento da ${empresa.nome}`} valor={<a className="underline" href={`tel:${empresa.telefone.replace(/\D/g, "")}`}>{empresa.telefone}</a>} />
      </Cartao>
    );
  }

  if (!lista.length) {
    return (
      <Cartao tom="ok" fonte={fonte} titulo="Sem interrupção registrada" selo="Normal" icone={icone}>

        {rodape}
      </Cartao>
    );
  }

  if (afetando.length) {
    const programada = afetando.every((i) => i.programada);
    return (
      <Cartao
        tom={programada ? "atencao" : "alerta"}
        fonte={fonte}
        titulo={programada ? "Desligamento programado na sua região" : "Falha de energia na sua região"}
        selo={programada ? "Programada" : "Atenção"}
        icone={programada ? <Clock className="h-5 w-5" /> : <TriangleAlert className="h-5 w-5" />}
      >
        <p>
          A {afetando[0].empresa ?? nome} informa interrupção em andamento que pode atingir {ehBairro ? "o seu bairro" : "a sua rua"}.
        </p>
        {afetando.map((i) => (
          <BlocoEnergia key={`${i.id}-${i.bairro}`} item={i} ehBairro={ehBairro} />
        ))}
        {rodape}
      </Cartao>
    );
  }

  // A Cocel informa só o bairro, então não dá para dizer se a rua foi atingida.
  const semLugar = !!empresa?.lida;
  return (
    <Cartao
      tom={semLugar ? "atencao" : "ok"}
      fonte={fonte}
      titulo={semLugar ? `Há interrupção em ${cidade}` : "Sem interrupção registrada"}
      selo={semLugar ? "Confira o bairro" : "Normal"}
      icone={semLugar ? <TriangleAlert className="h-5 w-5" /> : <CircleCheck className="h-5 w-5" />}
    >
      {semLugar && <p>A {nome} informa só o bairro. Veja se o seu está na lista.</p>}
      <details open={semLugar}>
        <summary className="cursor-pointer text-sm font-medium text-blue-700 dark:text-blue-300">{semLugar ? "Interrupções" : "Outras interrupções"} em {cidade} ({lista.length})</summary>
        <ul className="mt-3 space-y-2">
        {lista.map((i) => (
          <li
            key={`${i.id}-${i.bairro}`}
            className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded-xl border border-border bg-muted/50 px-3.5 py-2.5 dark:border-white/5 dark:bg-black/20"
          >
            <span className="font-medium text-foreground dark:text-slate-100">{tituloBairro(i.bairro)}</span>
            <span className="text-xs text-muted-foreground">
              {i.consumidores === 1 ? "1 consumidor" : `${fmtNumero(i.consumidores)} consumidores`}
              {i.inicio ? ` · desde ${fmtHoraIso(i.inicio)}` : ""}
            </span>
            {i.distancia != null && (
              <span className="ml-auto whitespace-nowrap text-xs text-muted-foreground">
                ~{fmtDistancia(i.distancia)} de você
              </span>
            )}
          </li>
        ))}
        </ul>
      </details>
      {rodape}
    </Cartao>
  );
}

function BlocoEnergia({ item, ehBairro }: { item: Interrupcao; ehBairro?: boolean }) {
  const nota = item.noBairro
    ? ehBairro
      ? `Bairro consultado: ${tituloBairro(item.bairro)}.`
      : `Bairro estimado para a sua rua: ${tituloBairro(item.bairro)}.`
    : item.distancia != null
      ? `Interrupção registrada a cerca de ${fmtDistancia(item.distancia)} da sua ${ehBairro ? "região" : "rua"}, no bairro ${tituloBairro(item.bairro)}.`
      : `Interrupção registrada no bairro ${tituloBairro(item.bairro)}.`;

  return (
    <div className="space-y-2 rounded-xl border border-border bg-muted/40 p-3.5 dark:border-white/10 dark:bg-black/25">
      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-foreground/80 dark:text-slate-300">
        <Users className="h-3.5 w-3.5" />
        {item.programada ? "Desligamento programado" : "Interrupção não programada"}
      </p>
      <Andamento inicio={item.inicio} previsao={item.previsao} />
      <Linha chave="Bairro" valor={tituloBairro(item.bairro)} />
      <Linha chave="Consumidores afetados" valor={fmtNumero(item.consumidores)} />
      <Linha chave="Início" valor={item.inicio ? fmtHoraIso(item.inicio) : "—"} />
      <Linha chave="Previsão de retorno" valor={item.previsao ? fmtHoraIso(item.previsao) : "Sem previsão informada"} />
      {item.statusEquipe && <Linha chave="Equipe" valor={item.statusEquipe} />}
      <p className="text-xs leading-relaxed text-muted-foreground">{nota}</p>
      <LinhaDoTempo id={item.id} />
    </div>
  );
}

/* ------------------------------- Água -------------------------------- */

function CartaoAgua({ agua }: { agua: Agua | null }) {
  const icone = <Droplets className="h-5 w-5" />;

  if (!agua) {
    return (
      <Cartao tom="neutro" fonte="Água · Sanepar" titulo="Verificando paradas no abastecimento" selo="..." icone={icone}>
        <Esqueleto />
      </Cartao>
    );
  }

  if (agua.ressalva && !agua.paradas.length) {
    return (
      <Cartao tom="neutro" fonte="Água" titulo="Não sabemos se há falta de água aqui" selo="Sem dados" icone={icone}>
        <p>{agua.ressalva} Por isso, não há aviso oficial de falta de água neste endereço.</p>
      </Cartao>
    );
  }

  if (!agua.ok) {
    return (
      <Cartao tom="neutro" fonte="Água · Sanepar" titulo="Não foi possível verificar agora" selo="Sem dados" icone={icone}>
        <p className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-3 text-rose-800 dark:border-rose-400/20 dark:text-rose-100">
          {agua.erro ?? "A Sanepar não respondeu. Tente atualizar em instantes."}
        </p>
      </Cartao>
    );
  }

  const paradas = agua.paradas;
  const rodape = (
    <p className="text-xs leading-relaxed text-muted-foreground">
      Não vale para quem recebe água de serviço municipal · Sanepar 0800 200 0115
    </p>
  );

  if (!paradas.length) {
    return (
      <Cartao
        tom="ok"
        fonte="Água · Sanepar"
        titulo="Sem interrupção registrada"
        selo="Normal"
        icone={<CircleCheck className="h-5 w-5" />}
      >

        {rodape}
      </Cartao>
    );
  }

  const emExecucao = paradas.some((p) => p.situacao === 2);
  const soPrevista = paradas.every((p) => p.situacao === 1);
  const titulo = emExecucao
    ? "Falha no abastecimento de água na sua região"
    : soPrevista
      ? "Manutenção programada no abastecimento de água"
      : "Abastecimento de água em normalização";
  const selo = emExecucao ? "Atenção" : soPrevista ? "Programada" : "Normalizando";
  const tom: Tom = emExecucao ? "alerta" : "atencao";

  return (
    <Cartao
      tom={tom}
      fonte="Água · Sanepar"
      titulo={titulo}
      selo={selo}
      icone={emExecucao || soPrevista ? <TriangleAlert className="h-5 w-5" /> : <Clock className="h-5 w-5" />}
    >
      <p>A Sanepar registra parada no abastecimento que atinge o seu endereço.</p>
      {paradas.map((p, i) => (
        <BlocoAgua key={`${p.codigo}-${i}`} parada={p} />
      ))}
      {rodape}
    </Cartao>
  );
}

function BlocoAgua({ parada }: { parada: Parada }) {
  const motivo = motivoLegivel(parada.motivo);
  const inicio = fmtHoraIso(parada.inicio);
  const normalizacao = fmtHoraIso(parada.normalizacao);
  const fim = fmtHoraIso(parada.fim);
  return (
    <div className="space-y-2 rounded-xl border border-border bg-muted/40 p-3.5 dark:border-white/10 dark:bg-black/25">
      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-foreground/80 dark:text-slate-300">
        <Droplets className="h-3.5 w-3.5" />
        {parada.situacaoTexto}
      </p>
      <Andamento inicio={parada.inicio} previsao={parada.normalizacao ?? parada.fim} />
      {motivo && <Linha chave="Motivo" valor={motivo} />}
      {inicio && <Linha chave={parada.situacao === 1 ? "Início previsto" : "Início"} valor={inicio} />}
      {normalizacao ? (
        <Linha chave="Previsão de normalização" valor={normalizacao} />
      ) : (
        fim && <Linha chave="Previsão de fim" valor={fim} />
      )}
    </div>
  );
}

/* ------------------------------ Resultado ----------------------------- */

type Props = {
  selecao: Selecao;
  dados: Situacao | null;
  carregando: boolean;
  atualizadoEm: Date | null;
  onAtualizar: () => void;
  salvo: boolean;
  onMapa: () => void;
  onSalvar: () => void;
};

export function Resultados({ selecao, dados, carregando, atualizadoEm, onAtualizar, salvo, onSalvar, onMapa }: Props) {
  const bairro = dados?.bairroAproximado ?? dados?.energia?.bairroAproximado ?? null;
  const ehBairro = selecao.tipo === "bairro";

  return (
    <section id="consulta" className="mx-auto w-full max-w-6xl scroll-mt-24 px-4 pb-8 pt-4 sm:px-8">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
            Consulta
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            {ehBairro ? `Bairro ${selecao.rua}` : selecao.rua}
          </h2>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
            <MapPin className="h-4 w-4 text-muted-foreground" />
            <button type="button" onClick={onMapa} className="cursor-pointer font-medium text-sky-700 hover:underline dark:text-sky-300">
              Ver mapa de {selecao.municipio}
            </button>
            {bairro && !ehBairro && (
              <>
                <span className="hidden text-muted-foreground/50 sm:inline">•</span>
                <span className="max-sm:w-full">
                  Bairro estimado: <span className="text-foreground dark:text-slate-200">{tituloBairro(bairro)}</span>
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {atualizadoEm && !carregando && (
            <span className="hidden text-xs text-muted-foreground sm:inline">
              Atualizado às {fmtHoraCurta(atualizadoEm.toISOString())}
            </span>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onSalvar}
            aria-pressed={salvo}
            className={cn(
              "h-9 border-border bg-card hover:bg-secondary dark:border-white/10 dark:bg-white/5",
              salvo
                ? "text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-200"
                : "text-foreground dark:text-slate-200 dark:hover:bg-white/10 dark:hover:text-white",
            )}
          >
            {salvo ? <BookmarkCheck className="size-3.5" /> : <Bookmark className="size-3.5" />}
            {salvo ? "Salvo" : "Salvar local"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onAtualizar}
            disabled={carregando}
            className="h-9 border-border bg-card text-foreground hover:bg-secondary dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <RefreshCw className={cn("size-3.5", carregando && "animate-spin")} />
            Atualizar
          </Button>
          {dados && <Compartilhar selecao={selecao} dados={dados} />}
        </div>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <CartaoEnergia energia={dados?.energia ?? null} cidade={selecao.municipio} ehBairro={ehBairro} />
        <CartaoAgua agua={dados?.agua ?? null} />
      </div>

      {!carregando && dados && <HistoricoLocal selecao={selecao} />}

      {!carregando && dados && <Comunidade selecao={selecao} situacao={dados} />}

      {!carregando && dados && (
        <details className="mt-4 rounded-xl border border-border bg-card">
          <summary className="cursor-pointer px-5 py-4 text-sm font-semibold">Avisos por e-mail e WhatsApp</summary>
          <AvisosCanais selecao={selecao} />
        </details>
      )}

      <p className="mt-4 flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
        <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        A consulta da Copel inclui o bairro estimado e ocorrências a até 600 m.
      </p>
    </section>
  );
}
