import { useState } from "react";
import { Bell, BellOff, BellRing, Copy, Mail, Monitor, MessageCircle, MapPin, X } from "lucide-react";
import type { CanalLocal } from "@/lib/api";
import { idLocal, rotuloLocal, type LocalSalvo } from "@/lib/locais";
import type { EstadoPermissao } from "@/lib/notificacoes";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Props = {
  locais: LocalSalvo[];
  canais: CanalLocal[];
  aviso: string;
  ocupado: boolean;
  perm: EstadoPermissao;
  ativados: string[];
  onAlternarLocal: (id: string, canal?: "Desktop" | CanalLocal["canal"]) => void;
  onPedirPermissao: () => void;
  onAbrirLocal: (local: LocalSalvo) => void;
  onRemoverLocal: (id: string) => void;
  onCopiar: (origem: LocalSalvo, destino: LocalSalvo) => void;
};

export function Notificacoes({
  locais, canais, aviso, ocupado,
  perm,
  ativados,
  onAlternarLocal,
  onPedirPermissao,
  onAbrirLocal,
  onRemoverLocal,
  onCopiar,
}: Props) {
  const [copia, setCopia] = useState<{ origem: string; destino: string } | null>(null);
  const concedida = perm === "concedida";
  const bloqueada = perm === "negado" || perm === "indisponivel";
  const doLocal = (id: string) => canais.filter(c => idLocal(c.municipio, c.rua) === id);
  const qtdLigados = locais.filter(l => ativados.includes(l.id) || doLocal(l.id).some(c => c.ativo)).length;

  const statusTexto = qtdLigados
    ? `Notificações ativas para ${qtdLigados} ${qtdLigados === 1 ? "local" : "locais"}.`
    : "Alertas de falta de energia e água";

  return (
    <section id="notificacoes" className="mx-auto w-full max-w-6xl px-4 pb-5 sm:px-8">
      <div className="mb-4 flex items-center gap-2">
        <h2 className="text-lg font-semibold tracking-tight">Meus locais</h2>
        <span className="rounded-md bg-secondary px-2 py-0.5 text-xs font-semibold">{locais.length}</span>
      </div>
      <div className="rounded-xl border border-border bg-card p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span
                className={cn(
                  "grid h-10 w-10 shrink-0 place-items-center rounded-xl border",
                  concedida
                    ? "border-emerald-600/25 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
                    : "border-border bg-secondary text-muted-foreground dark:border-white/10 dark:bg-white/5",
                )}
              >
                {concedida ? <BellRing className="h-4.5 w-4.5" /> : <Bell className="h-4.5 w-4.5" />}
              </span>
              <div>
                <p className="text-sm font-semibold text-foreground">{statusTexto}</p>
                <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted-foreground">
                  Escolha os canais de cada local. Desktop controla este navegador. Para cancelar avisos vinculados a outro dispositivo, use o link da mensagem.
                </p>
              </div>
            </div>

            {!concedida && (
              <Button
                type="button"
                onClick={onPedirPermissao}
                disabled={bloqueada}
                className="h-10 shrink-0 rounded-lg px-4 text-sm"
              >
                <BellRing className="size-4" />
                {perm === "negado"
                  ? "Bloqueadas no navegador"
                  : perm === "indisponivel"
                    ? "Indisponível"
                    : "Permitir no desktop"}
              </Button>
            )}
          </div>

          <div className="mt-5 border-t border-border pt-4 dark:border-white/8">
            {aviso && <p role="status" className="mb-3 text-sm font-medium">{aviso}</p>}
            {locais.length === 0 ? (
              <div className="flex flex-col gap-2 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
                <p>Salve uma rua ou bairro após a consulta para receber alertas.</p>
                <a
                  href="#inicio" onClick={e => { e.preventDefault(); const campo = document.querySelector<HTMLInputElement>("#local"); campo?.focus({preventScroll:true}); campo?.select(); window.scrollTo({top:0}); }}
                  className="inline-flex shrink-0 items-center gap-1.5 text-sm font-medium text-sky-700 hover:underline dark:text-sky-300"
                >
                  <MapPin className="h-3.5 w-3.5" />
                  Buscar endereço
                </a>
              </div>
            ) : (
              <ul className="space-y-2.5">
                {locais.map((l) => {
                  const vinculados = doLocal(l.id);
                  const fontes = locais.filter(f => f.id !== l.id);
                  const origem = copia?.destino === l.id ? fontes.find(f => f.id === copia.origem) : undefined;
                  const navegador = ativados.includes(l.id);
                  const ligado = navegador || vinculados.some(c => c.ativo || c.pendente);
                  const opcoes = (["Desktop", "E-mail", "WhatsApp"] as const).flatMap(canal => {
                    const itens = vinculados.filter(c => c.canal === canal);
                    if (canal !== "Desktop" && !itens.length) return [];
                    const pendente = itens.some(c => c.pendente);
                    const ativo = canal === "Desktop" ? navegador : itens.some(c => c.ativo);
                    return [{ canal, ativo, pendente }];
                  });
                  const estado = ligado ? "Pausar todos" : "Ativar todos";
                  const desabilitado = ocupado || (bloqueada && !ligado && !vinculados.length);
                  return (
                    <li
                      key={l.id}
                      className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border bg-muted/40 px-3.5 py-3 dark:border-white/8 dark:bg-black/20"
                    >
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => onAbrirLocal(l)}
                          title={`Consultar ${rotuloLocal(l)}, ${l.municipio}`}
                          className="flex max-w-full cursor-pointer items-center gap-1.5 text-left text-sm font-medium text-foreground transition-colors hover:text-sky-700 dark:hover:text-sky-300"
                        >
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                          <span className="break-words">{rotuloLocal(l)}</span>
                        </button>
                        <p className="mt-0.5 pl-5 text-xs text-muted-foreground">{l.municipio} · PR</p>
                      </div>

                      <label className="flex items-center gap-2 text-xs text-muted-foreground">
                        <span className="hidden sm:inline">{estado}</span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={ligado}
                          aria-label={`${estado} os avisos de ${rotuloLocal(l)}, ${l.municipio}`}
                          title={
                            desabilitado
                              ? "Notificações bloqueadas neste navegador"
                              : ligado
                                ? "Desligar avisos deste local"
                                : "Ligar avisos deste local"
                          }
                          onClick={() => onAlternarLocal(l.id)}
                          disabled={desabilitado}
                          className={cn(
                            "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 disabled:cursor-not-allowed disabled:opacity-50",
                            ligado
                              ? "border-emerald-600/30 bg-emerald-500 dark:border-emerald-400/40"
                              : "border-border bg-muted dark:border-white/10 dark:bg-white/10",
                          )}
                        >
                          <span
                            className={cn(
                              "block h-4 w-4 rounded-full bg-white shadow-sm transition-transform",
                              ligado ? "translate-x-6" : "translate-x-1",
                            )}
                          />
                        </button>
                      </label>

                      <button
                        type="button"
                        disabled={ocupado}
                        onClick={() => onRemoverLocal(l.id)}
                        aria-label={`Remover ${rotuloLocal(l)}, ${l.municipio}`}
                        title="Remover local"
                        className="grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                      <div className="flex w-full flex-wrap gap-2 pt-1 sm:pl-5">
                        {opcoes.map(({ canal, ativo, pendente }) => {
                          const Icone = canal === "Desktop" ? Monitor : canal === "E-mail" ? Mail : MessageCircle;
                          const ligadoCanal = ativo || pendente;
                          return (
                            <button
                              key={canal}
                              type="button"
                              role="switch"
                              aria-checked={ligadoCanal}
                              aria-label={`${canal} · ${rotuloLocal(l)}, ${l.municipio}${pendente ? " · confirmação pendente" : ""}`}
                              disabled={ocupado || (canal === "Desktop" && bloqueada && !ativo)}
                              onClick={() => onAlternarLocal(l.id, canal)}
                              className="flex min-h-10 grow cursor-pointer items-center gap-2 rounded-lg border border-border bg-card px-3 text-xs font-medium transition-colors hover:border-blue-400 focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-50 sm:grow-0"
                            >
                              <Icone className="size-4 text-muted-foreground" />
                              {canal}
                              {pendente && <span className="text-amber-700 dark:text-amber-300">Pendente</span>}
                              <span className={cn("ml-auto flex h-5 w-9 items-center rounded-full transition-colors",
                                ativo ? "bg-emerald-500" : pendente ? "bg-amber-500" : "bg-slate-400 dark:bg-slate-600")}>
                                <span className={cn("size-4 rounded-full bg-white shadow-sm transition-transform", ligadoCanal ? "translate-x-[18px]" : "translate-x-0.5")} />
                              </span>
                            </button>
                          );
                        })}
                        {fontes.length > 0 && !origem && (
                          <button type="button" disabled={ocupado}
                            onClick={() => setCopia({ origem: fontes[0].id, destino: l.id })}
                            className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 px-2 text-xs font-medium text-blue-700 hover:underline dark:text-blue-300 sm:ml-auto">
                            <Copy className="size-3.5" /> Copiar de outro local
                          </button>
                        )}
                      </div>
                      {origem && (
                        <div className="w-full space-y-2 rounded-lg border border-border bg-card p-3 text-xs sm:ml-5">
                          <label className="block font-semibold">
                            Copiar configurações de
                            <select className="mt-2 block w-full rounded-lg border border-border bg-card p-2 text-sm font-normal"
                              value={origem.id} onChange={e => setCopia({ origem: e.target.value, destino: l.id })}>
                              {fontes.map(f => <option key={f.id} value={f.id}>{rotuloLocal(f)} · {f.municipio}</option>)}
                            </select>
                          </label>
                          <p className="font-medium">
                            Desktop {ativados.includes(origem.id) ? "ativo" : "pausado"}
                            {doLocal(origem.id).filter(c => c.copiavel).map((c, i) =>
                              <span key={i}> · {c.canal} {c.ativo ? "ativo" : "pausado"}</span>)}
                          </p>
                          <p className="leading-relaxed text-muted-foreground">
                            Somente os canais acima serão aplicados a {rotuloLocal(l)}. Nenhuma mensagem será enviada.
                            {doLocal(origem.id).some(c => !c.copiavel) && " Canais pendentes ou confirmados em outro navegador ficam de fora."}
                          </p>
                          <div className="flex flex-wrap gap-2">
                            <Button type="button" size="sm" disabled={ocupado} onClick={() => { onCopiar(origem, l); setCopia(null); }}>Copiar configurações</Button>
                            <Button type="button" size="sm" variant="ghost" onClick={() => setCopia(null)}>Cancelar</Button>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            {bloqueada && locais.length > 0 && (
              <p className="mt-3 flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-200/90">
                <BellOff className="h-3.5 w-3.5" />
                {perm === "negado"
                  ? "Para ligar os avisos no desktop, libere as notificações para este site nas configurações do navegador e recarregue a página."
                  : "Use um navegador com suporte a notificações para receber avisos no desktop."}
              </p>
            )}
          </div>
        </div>

    </section>
  );
}
