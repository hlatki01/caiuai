import { useEffect, useState, type FormEvent } from "react";
import { CircleAlert, CircleCheck, Droplets, History, ThumbsDown, ThumbsUp, Users, Wifi, Zap } from "lucide-react";
import { FonteInternet } from "@/components/FonteInternet";
import { GraficoFaltas } from "@/components/GraficoFaltas";
import { Button } from "@/components/ui/button";
import {
  buscarComunidade,
  buscarOperadoras,
  relatarComunidade,
  sugerirOperadora,
  votarRelato,
  votarSintoma,
  type ComunidadeDados,
  type RelatoComunidade,
  type Selecao,
  type Servico,
  type Situacao,
  type VotoRelato,
} from "@/lib/api";
import { getDispositivo } from "@/lib/dispositivo";
import { fmtDecorrido, fmtDuracao, fmtHoraIso } from "@/lib/format";
import { cn } from "@/lib/utils";

function BotaoVoto({
  tipo,
  ativo,
  total,
  onClick,
  disabled,
}: {
  tipo: VotoRelato;
  ativo: boolean;
  total: number;
  onClick: () => void;
  disabled?: boolean;
}) {
  const Icone = tipo === "cima" ? ThumbsUp : ThumbsDown;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={ativo}
      aria-label={tipo === "cima" ? "Confirmo este relato" : "Não confio neste relato"}
      title={tipo === "cima" ? "Confirmo que aconteceu" : "Acho que não procede"}
      className={cn(
        "inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60",
        ativo
          ? tipo === "cima"
            ? "border-emerald-600/40 bg-emerald-500/15 text-emerald-800 dark:border-emerald-400/40 dark:bg-emerald-400/15 dark:text-emerald-200"
            : "border-rose-500/40 bg-rose-500/15 text-rose-800 dark:border-rose-400/40 dark:bg-rose-400/15 dark:text-rose-200"
          : "border-border bg-card text-muted-foreground hover:text-foreground dark:border-white/10 dark:bg-white/5 dark:hover:text-white",
      )}
    >
      <Icone className="h-3.5 w-3.5" />
      <span className="tabular-nums">{total}</span>
    </button>
  );
}

function LinhaRelato({
  relato,
  emAndamento,
  ocupado,
  onVotar,
}: {
  relato: RelatoComunidade;
  emAndamento?: boolean;
  ocupado: string | null;
  onVotar: (voto: VotoRelato) => void;
}) {
  const servico = relato.servico === "energia" ? "Energia" : relato.servico === "agua" ? "Água" : `Internet ${relato.operadora?.nome ?? ""}`.trim();
  const pessoas = relato.pessoas === 1 ? "1 pessoa relatou" : `${relato.pessoas} pessoas confirmam`;
  const detalhe = emAndamento
    ? relato.recente ? `Em andamento há ${fmtDecorrido(relato.inicio)} · ${pessoas}` : `Sem confirmação recente · última há ${fmtDecorrido(relato.confirmadoEm)}`
    : relato.duracaoMs != null
      ? `Ficou fora por ${fmtDuracao(relato.duracaoMs)}`
      : "Duração não informada";
  const problema = relato.problema ? ` · ${relato.problema}` : "";
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 text-sm dark:border-white/8 dark:bg-black/20">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-medium text-foreground">
          {relato.origem} · {servico} · {fmtHoraIso(relato.inicio) || "—"}
        </span>
        <span className={cn("text-xs", emAndamento ? "text-amber-700 dark:text-amber-200/90" : "text-muted-foreground")}>
          {detalhe}{problema}
        </span>
      </span>
      <div className="flex items-center gap-1.5">
        <BotaoVoto
          tipo="cima"
          ativo={relato.meuVoto === "cima"}
          total={relato.votosCima}
          onClick={() => onVotar("cima")}
          disabled={ocupado !== null}
        />
        <BotaoVoto
          tipo="baixo"
          ativo={relato.meuVoto === "baixo"}
          total={relato.votosBaixo}
          onClick={() => onVotar("baixo")}
          disabled={ocupado !== null}
        />
      </div>
    </li>
  );
}

const PROBLEMAS = [["sem_conexao", "Sem conexão"], ["lenta", "Internet lenta"], ["oscilando", "Oscilando"]] as const;

/** Nenhuma fonte de internet pode ser copiada para cá: só aparece o que os moradores contam, por operadora. */
function Internet({ abertos, ocupado, onRelatar }: {
  abertos: RelatoComunidade[]; ocupado: boolean; onRelatar: (acao: "sem" | "voltou", d: { operadora: string; problema: string }) => void;
}) {
  const [operadoras, setOperadoras] = useState<{ id: string; nome: string }[]>([]);
  const [operadora, setOperadora] = useState(() => { try { return localStorage.getItem("operadora") ?? ""; } catch { return ""; } });
  const [problema, setProblema] = useState<string>("sem_conexao");
  const [nome, setNome] = useState("");
  const [aviso, setAviso] = useState("");
  useEffect(() => { buscarOperadoras().then(setOperadoras).catch(() => setAviso("Não foi possível carregar as operadoras.")); }, []);
  const campo = "mt-1.5 block h-10 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground";
  const minha = operadoras.some(o => o.id === operadora) ? operadora : "";

  function escolher(id: string) {
    setOperadora(id);
    try { localStorage.setItem("operadora", id); } catch { /* sem armazenamento */ }
  }
  async function sugerir(e: FormEvent) {
    e.preventDefault();
    try {
      await sugerirOperadora(nome);
      setNome("");
      setAviso("Sugestão recebida. O provedor aparece na lista depois de conferido.");
    } catch (erro) {
      setAviso(erro instanceof Error ? erro.message : "Não foi possível enviar a sugestão.");
    }
  }
  return (
    <div className="mt-4 rounded-xl border border-border bg-muted/40 p-4 dark:border-white/8 dark:bg-black/20">
      <p className="flex items-center gap-2 text-sm font-semibold text-foreground"><Wifi className="h-4 w-4 text-muted-foreground" /> Internet</p>
      <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
        {abertos.length ? abertos.map(r => `${r.operadora?.nome}: ${r.problema?.toLowerCase()} desde ${fmtHoraIso(r.inicio)}`).join(" · ") : "Nenhum relato em aberto."} <FonteInternet />
      </p>
      <div className="mt-3 grid gap-3 text-xs font-medium text-muted-foreground sm:grid-cols-2">
        <label>Operadora
          <select className={campo} value={minha} onChange={e => escolher(e.target.value)}>
            <option value="">Escolha</option>
            {operadoras.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}
          </select>
        </label>
        <label>Problema
          <select className={campo} value={problema} onChange={e => setProblema(e.target.value)}>
            {PROBLEMAS.map(([id, texto]) => <option key={id} value={id}>{texto}</option>)}
          </select>
        </label>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" className="h-9" disabled={ocupado || !minha} onClick={() => onRelatar("sem", { operadora: minha, problema })}>Relatar falha</Button>
        <Button type="button" variant="outline" size="sm" className="h-9" disabled={ocupado || !minha} onClick={() => onRelatar("voltou", { operadora: minha, problema })}>A internet já voltou</Button>
      </div>
      <details className="mt-3 text-xs">
        <summary className="cursor-pointer font-medium text-blue-700 dark:text-blue-300">Meu provedor não está na lista</summary>
        <form onSubmit={e => void sugerir(e)} className="mt-2 flex gap-2">
          <input aria-label="Nome do provedor" required minLength={2} maxLength={60} value={nome} onChange={e => setNome(e.target.value)} className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-card px-3 text-sm" />
          <Button type="submit" size="sm" variant="outline" className="h-9">Sugerir</Button>
        </form>
      </details>
      {aviso && <p role="status" className="mt-2 text-xs">{aviso}</p>}
    </div>
  );
}

const NOME: Record<Servico, string> = { energia: "a luz", agua: "a água", internet: "a internet" };

export function Comunidade({ selecao, situacao }: { selecao: Selecao; situacao: Situacao | null }) {
  const [dispositivo] = useState(getDispositivo);
  const [dados, setDados] = useState<ComunidadeDados | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [avisoOk, setAvisoOk] = useState(true);

  const tipoLocal: "rua" | "bairro" = selecao.tipo === "bairro" ? "bairro" : "rua";
  const municipio = selecao.municipio;
  const nome = selecao.rua;

  useEffect(() => {
    const ctrl = new AbortController();
    setCarregando(true);
    setDados(null);
    setAviso(null);
    buscarComunidade({ tipoLocal, municipio, nome, dispositivo }, ctrl.signal)
      .then((d) => {
        if (!ctrl.signal.aborted) setDados(d);
      })
      .catch((e) => {
        if ((e as Error).name !== "AbortError" && !ctrl.signal.aborted) setDados(null);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setCarregando(false);
      });
    return () => ctrl.abort();
  }, [tipoLocal, municipio, nome, dispositivo]);

  async function recarregar() {
    const d = await buscarComunidade({ tipoLocal, municipio, nome, dispositivo });
    setDados(d);
  }

  function infoOficial(servico: "energia" | "agua"): { ativa: boolean; inicio: string | null; fonte: string } {
    if (servico === "energia") {
      const afetando = situacao?.energia.ok ? situacao.energia.interrupcoes.filter((i) => i.afeta) : [];
      const inicios = afetando
        .map((i) => i.inicio)
        .filter((x): x is string => !!x)
        .sort();
      return { ativa: afetando.length > 0, inicio: inicios[0] ?? null, fonte: afetando[0]?.empresa ?? "Copel" };
    }
    const paradas = situacao?.agua.ok ? situacao.agua.paradas.filter((p) => p.situacao !== 4) : [];
    const inicios = paradas
      .map((p) => p.inicio)
      .filter((x): x is string => !!x)
      .sort();
    return { ativa: paradas.length > 0, inicio: inicios[0] ?? null, fonte: "Sanepar" };
  }

  async function relatar(servico: Servico, acao: "sem" | "voltou", internet?: { operadora: string; problema: string }) {
    setOcupado(`${servico}-${acao}`);
    setAviso(null);
    try {
      const oficial = servico === "internet" ? null : infoOficial(servico);
      const resp = await relatarComunidade({
        tipoLocal,
        municipio,
        nome,
        dispositivo,
        servico,
        acao,
        inicio: acao === "voltou" ? (oficial?.inicio ?? undefined) : undefined,
        ...internet,
      });
      await recarregar();
      setAvisoOk(true);
      const alvo = NOME[servico];
      if (acao === "sem") {
        setAviso(
          resp.jaRegistrado
            ? `Sua confirmação foi somada à falta já registrada aqui: ${resp.relato.pessoas} ${resp.relato.pessoas === 1 ? "pessoa" : "pessoas"} até agora.`
            : `Registramos que ${alvo} caiu. Quando voltar, toque em "já voltou" para encerrar e guardar quanto tempo ficou fora.`,
        );
      } else if (resp.jaRegistrado) {
        setAviso(`Você já avisou que ${alvo} voltou aqui.`);
      } else {
        setAviso(`Obrigado! Registramos que ${alvo} voltou.`);
      }
    } catch (e) {
      setAvisoOk(false);
      setAviso(e instanceof Error ? e.message : "Não foi possível registrar agora. Tente novamente.");
    } finally {
      setOcupado(null);
    }
  }

  async function votar(id: string, voto: VotoRelato) {
    setOcupado(`voto-${id}-${voto}`);
    try {
      const r = await votarRelato({ relatoId: id, voto, dispositivo });
      const trocar = (item: RelatoComunidade) =>
        item.id === id
          ? { ...item, votosCima: r.votosCima, votosBaixo: r.votosBaixo, meuVoto: r.meuVoto }
          : item;
      setDados((d) => (d ? { ...d, abertos: d.abertos.map(trocar), historico: d.historico.map(trocar) } : d));
    } catch (e) {
      setAvisoOk(false);
      setAviso(e instanceof Error ? e.message : "Não foi possível votar agora. Tente novamente.");
    } finally {
      setOcupado(null);
    }
  }

  async function votarSintomaLocal(servico: Servico, sintoma: string) {
    setOcupado(`sintoma-${servico}-${sintoma}`);
    try {
      await votarSintoma({ tipoLocal, municipio, nome, dispositivo, servico, sintoma });
      await recarregar();
    } catch (e) {
      setAvisoOk(false);
      setAviso(e instanceof Error ? e.message : "Não foi possível votar agora. Tente novamente.");
    } finally {
      setOcupado(null);
    }
  }



  return (
    <div className="mt-4 rounded-xl border border-border bg-card p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-border bg-secondary text-emerald-700 dark:border-white/10 dark:bg-white/5 dark:text-emerald-300">
          <Users className="h-4.5 w-4.5" />
        </span>
        <div>
          <h3 className="text-base font-semibold tracking-tight text-foreground">Comunidade</h3>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            Registre uma falta ou confirme que o serviço voltou.
          </p>
        </div>
      </div>

      {aviso && (
        <p
          role={avisoOk ? "status" : "alert"}
          className={cn(
            "mt-3 flex items-start gap-2 rounded-xl border px-3.5 py-3 text-sm",
            avisoOk
              ? "border-emerald-600/25 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/25 dark:text-emerald-200"
              : "border-rose-500/25 bg-rose-500/10 text-rose-800 dark:border-rose-400/25 dark:text-rose-100",
          )}
        >
          {avisoOk ? <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" /> : <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />}
          <span>{aviso}</span>
        </p>
      )}

      {carregando && !dados ? (
        <p className="mt-4 text-sm text-muted-foreground">Carregando relatos da comunidade...</p>
      ) : !dados ? (
        <p className="mt-4 text-sm text-muted-foreground">Não foi possível carregar os relatos agora.</p>
      ) : (
        <>
          {tipoLocal === "bairro" && (
            <p className="mt-2 text-xs text-muted-foreground">
              Inclui ruas associadas por CEP ou proximidade. Encerre cada relato na rua de origem.
            </p>
          )}
          <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
            {(["energia", "agua"] as const).map((servico) => {
              const abertosServ = dados.abertos.filter((r) => r.servico === servico);
              const aberto = abertosServ.find(r => r.direto);
              const oficial = infoOficial(servico);
              const ehEnergia = servico === "energia";
              // Este dispositivo já avisou "voltou" para a falha atual (oficial ou recente).
              const jaVoltei = dados.historico.some(
                (r) =>
                  r.servico === servico &&
                  r.direto && r.euVoltei &&
                  (r.inicio === oficial.inicio || Date.now() - new Date(r.fim ?? 0).getTime() < 2 * 3600000),
              );
              const Icone = ehEnergia ? Zap : Droplets;
              const semTexto = ehEnergia ? "Estou sem luz" : "Estou sem água";
              const voltouTexto = ehEnergia ? "A luz já voltou" : "A água já voltou";
              const pergunta = ehEnergia ? "Como está a luz?" : "Como está a água?";
              return (
                <div
                  key={servico}
                  className="rounded-xl border border-border bg-muted/40 p-4 dark:border-white/8 dark:bg-black/20"
                >
                  <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
                    <Icone className="h-4 w-4 text-muted-foreground" />
                    {ehEnergia ? "Energia elétrica" : "Água"}
                  </p>
                  <p
                    className={cn(
                      "mt-1.5 text-xs leading-relaxed",
                      aberto || (!jaVoltei && oficial.ativa)
                        ? "text-amber-700 dark:text-amber-200/90"
                        : jaVoltei
                          ? "text-emerald-700 dark:text-emerald-300/90"
                          : "text-muted-foreground",
                    )}
                  >
                    {aberto
                      ? `Falha em andamento desde ${fmtHoraIso(aberto.inicio) || "—"} (${fmtDecorrido(aberto.inicio)}).`
                      : abertosServ.length
                        ? `Falha nas ruas do bairro — ${abertosServ.map(r => r.origem).join(", ")}.`
                      : jaVoltei
                        ? `Você já avisou que ${ehEnergia ? "a luz" : "a água"} voltou aqui.`
                        : oficial.ativa
                          ? `A ${oficial.fonte} registra falha em andamento${oficial.inicio ? ` desde ${fmtHoraIso(oficial.inicio)}` : ""}. Toque em "já voltou" quando normalizar.`
                          : "Nenhum relato em aberto."}
                  </p>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={ocupado !== null}
                      onClick={() => void relatar(servico, "sem")}
                      className="h-9 rounded-lg border-rose-500/30 bg-rose-500/[0.06] text-rose-800 hover:bg-rose-500/15 hover:text-rose-900 dark:border-rose-400/25 dark:bg-rose-400/10 dark:text-rose-200 dark:hover:bg-rose-400/15 dark:hover:text-white"
                    >
                      {semTexto}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={ocupado !== null || jaVoltei}
                      onClick={() => void relatar(servico, "voltou")}
                      title={jaVoltei ? "Você já avisou que voltou aqui." : undefined}
                      className="h-9 rounded-lg border-emerald-600/30 bg-emerald-500/10 text-emerald-800 hover:bg-emerald-500/15 hover:text-emerald-900 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-200 dark:hover:bg-emerald-400/15 dark:hover:text-white"
                    >
                      {voltouTexto}
                    </Button>
                  </div>

                  <p className="mt-4 text-xs font-medium text-muted-foreground">{pergunta}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {dados.sintomas[servico].map((s) => (
                      <button
                        key={s.chave}
                        type="button"
                        onClick={() => void votarSintomaLocal(servico, s.chave)}
                        aria-pressed={s.votou}
                        disabled={ocupado !== null}
                        title={s.votou ? "Toque para remover seu voto" : "Toque para votar neste sintoma"}
                        className={cn(
                          "inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60",
                          s.votou
                            ? "border-sky-500/40 bg-sky-500/15 text-sky-800 dark:border-sky-400/40 dark:bg-sky-400/15 dark:text-sky-200"
                            : "border-border bg-card text-foreground/80 hover:bg-secondary dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10",
                        )}
                      >
                        {s.rotulo}
                        <span className="tabular-nums text-muted-foreground dark:text-slate-400">{s.total}</span>
                      </button>
                    ))}
                  </div>
                  {dados.sintomas[servico].filter(s => s.origens?.length).map(s => (
                    <p key={s.chave} className="mt-2 text-xs text-muted-foreground">
                      {s.rotulo} · {s.origens?.join(", ")}
                    </p>
                  ))}
                </div>
              );
            })}
          </div>

          <Internet abertos={dados.abertos.filter(r => r.servico === "internet" && r.direto)} ocupado={ocupado !== null} onRelatar={(acao, d) => void relatar("internet", acao, d)} />

          <GraficoFaltas grafico={dados.grafico} />

          {dados.abertos.length > 0 && (
            <div className="mt-5">
              <h4 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">
                <Users className="h-3.5 w-3.5" />
                Falhas em andamento
              </h4>
              <ul className="mt-2 space-y-2">
                {dados.abertos.map((r) => (
                  <LinhaRelato
                    key={r.id}
                    relato={r}
                    emAndamento
                    ocupado={ocupado}
                    onVotar={(v) => void votar(r.id, v)}
                  />
                ))}
              </ul>
            </div>
          )}

          <div className="mt-5">
            <h4 className="flex items-center gap-2 text-sm font-semibold">
              <History className="h-3.5 w-3.5" />
              Histórico de interrupções
            </h4>
            {dados.historico.length ? (
              <ul className="mt-2 space-y-2">
                {dados.historico.map((r) => (
                  <LinhaRelato
                    key={r.id}
                    relato={r}
                    ocupado={ocupado}
                    onVotar={(v) => void votar(r.id, v)}
                  />
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-xs text-muted-foreground">
                Nenhum relato encerrado.
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
