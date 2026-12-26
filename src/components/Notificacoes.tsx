import { useState, type FormEvent } from "react";
import { ArrowDown, ArrowUp, Bell, BellOff, BellRing, Briefcase, Building2, Copy, GraduationCap, House, Mail, Monitor, MessageCircle, MapPin, Pencil, Send, SlidersHorizontal, Star, Users, X } from "lucide-react";
import { Conta } from "@/components/Conta";
import { Dialogo } from "@/components/Dialogo";
import { ConviteInstalar } from "@/components/FaixaApp";
import { Preferencias } from "@/components/Preferencias";
import { testarCanal, type Canal } from "@/lib/api";
import { fmtHoraIso } from "@/lib/format";
import { ICONES, rotuloLocal, selecaoDeLocal, type Icone, type LocalSalvo } from "@/lib/locais";
import type { Locais } from "@/lib/useLocais";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const DESENHO: Record<Icone, typeof House> = { casa: House, trabalho: Briefcase, empresa: Building2, familia: Users, escola: GraduationCap, local: MapPin };
const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const acao = "inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-blue-700 hover:bg-secondary disabled:opacity-50 dark:text-blue-300";

function EditarLocal({ local, onSalvar, onFechar }: { local: LocalSalvo; onSalvar: (m: Partial<LocalSalvo>) => void; onFechar: () => void }) {
  const [apelido, setApelido] = useState(local.apelido ?? "");
  const [icone, setIcone] = useState<Icone>(local.icone ?? "local");
  function salvar(e: FormEvent) {
    e.preventDefault();
    onSalvar({ apelido: apelido.trim() || undefined, icone });
    onFechar();
  }
  return (
    <Dialogo titulo="Editar local" onFechar={onFechar}>
      <form onSubmit={salvar} className="space-y-5 text-sm">
        <p className="text-muted-foreground">{rotuloLocal(local)}, {local.municipio}</p>
        <label className="block font-medium">Apelido
          <input value={apelido} maxLength={40} onChange={e => setApelido(e.target.value)} placeholder="Casa da mãe" className="mt-1.5 block h-10 w-full rounded-lg border border-border bg-card px-3 font-normal" />
        </label>
        <fieldset>
          <legend className="font-medium">Ícone</legend>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {(Object.keys(ICONES) as Icone[]).map(i => {
              const D = DESENHO[i];
              return <button key={i} type="button" aria-pressed={icone === i} onClick={() => setIcone(i)}
                className="flex min-h-11 items-center justify-center gap-2 rounded-lg border border-border px-2 text-xs font-medium aria-pressed:border-blue-600 aria-pressed:bg-blue-600 aria-pressed:text-white"><D size={16} />{ICONES[i]}</button>;
            })}
          </div>
        </fieldset>
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onFechar}>Cancelar</Button><Button type="submit">Salvar</Button></div>
      </form>
    </Dialogo>
  );
}

export function Notificacoes({ L, onAbrirLocal, onRemoverLocal }: { L: Locais; onAbrirLocal: (l: LocalSalvo) => void; onRemoverLocal: (l: LocalSalvo) => void }) {
  const { todos, perm, ocupado, doLocal } = L;
  const [copia, setCopia] = useState<{ origem: string; destino: string } | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  const [ajustando, setAjustando] = useState<string | null>(null);
  const [filtro, setFiltro] = useState("");
  const [avisoTeste, setAvisoTeste] = useState("");
  const aviso = avisoTeste || L.aviso;
  const concedida = perm === "concedida";
  const bloqueada = perm === "negado" || perm === "indisponivel";
  // Favoritos primeiro, na ordem escolhida pela pessoa.
  const ordenados = [...todos].sort((a, b) => Number(!!b.favorito) - Number(!!a.favorito));
  const locais = ordenados.filter(l => semAcento(`${l.apelido ?? ""} ${rotuloLocal(l)} ${l.municipio}`).includes(semAcento(filtro.trim())));
  const qtdLigados = todos.filter(l => L.desktopLigado(l.id) || doLocal(l.id).some(c => c.ativo)).length;
  const emEdicao = todos.find(l => l.id === editando);
  const emAjuste = todos.find(l => l.id === ajustando);
  const agora = Date.now();

  function mover(l: LocalSalvo, passo: number) {
    const outro = ordenados[ordenados.indexOf(l) + passo];
    if (!outro || !!outro.favorito !== !!l.favorito) return;
    L.mudarLista(ordenados.map(x => (x === l ? outro : x === outro ? l : x)));
  }
  async function testar(l: LocalSalvo, canal: Canal) {
    setAvisoTeste("Enviando o teste…");
    try {
      await testarCanal(selecaoDeLocal(l), canal);
      setAvisoTeste(`Teste enviado por ${canal}. Se não chegar em alguns minutos, confira o sino no topo da página.`);
    } catch (e) {
      setAvisoTeste(e instanceof Error ? e.message : "Não foi possível enviar o teste.");
    }
  }

  const statusTexto = qtdLigados
    ? `Notificações ativas para ${qtdLigados} ${qtdLigados === 1 ? "local" : "locais"}.`
    : "Alertas de falta de energia e água";

  return (
    <section id="notificacoes" className="mx-auto w-full max-w-6xl px-4 pb-5 sm:px-8">
      <div className="mb-4 flex items-center gap-2">
        <h2 className="text-lg font-semibold tracking-tight">Meus locais</h2>
        <span className="rounded-md bg-secondary px-2 py-0.5 text-xs font-semibold">{todos.length}</span>
      </div>
      <ConviteInstalar />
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
                  Escolha os canais de cada local. “Desktop” é a notificação deste aparelho, inclusive no celular. Para cancelar avisos de outro navegador, entre na conta ou use o link da mensagem. Veja a <a href="/privacidade" target="_blank" className="font-medium text-blue-700 underline dark:text-blue-300">política de privacidade</a>.
                </p>
              </div>
            </div>

            {!concedida && (
              <Button
                type="button"
                onClick={() => void L.permitir()}
                disabled={bloqueada}
                className="h-10 shrink-0 rounded-lg px-4 text-sm"
              >
                <BellRing className="size-4" />
                {perm === "negado"
                  ? "Bloqueadas no navegador"
                  : perm === "indisponivel"
                    ? "Indisponível"
                    : "Permitir neste aparelho"}
              </Button>
            )}
          </div>

          <div className="mt-5 border-t border-border pt-4 dark:border-white/8">
            {aviso && <p role="status" className="mb-3 text-sm font-medium">{aviso}</p>}
            {todos.length > 1 && (
              <div className="mb-3 flex flex-wrap items-center gap-2">
                {todos.length > 3 && <input type="search" aria-label="Buscar nos meus locais" placeholder="Buscar nos meus locais" value={filtro} onChange={e => setFiltro(e.target.value)} className="h-10 min-w-0 flex-1 basis-56 rounded-lg border border-border bg-card px-3 text-sm" />}
                {L.canais.length > 0 && <>
                  <Button type="button" variant="outline" size="sm" className="h-10" disabled={ocupado} onClick={() => void L.alternarTodos(true)}>Ativar todos os locais</Button>
                  <Button type="button" variant="outline" size="sm" className="h-10" disabled={ocupado} onClick={() => void L.alternarTodos(false)}>Pausar todos os locais</Button>
                </>}
              </div>
            )}
            {todos.length === 0 ? (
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
                  const fontes = todos.filter(f => f.id !== l.id);
                  const IconeLocal = DESENHO[l.icone ?? "local"] ?? MapPin;
                  const pausado = vinculados.map(c => c.pausadoAte).find(p => p && new Date(p).getTime() > agora);
                  const confirmados = vinculados.filter(c => !c.pendente);
                  const origem = copia?.destino === l.id ? fontes.find(f => f.id === copia.origem) : undefined;
                  const navegador = L.desktopLigado(l.id);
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
                      <button type="button" onClick={() => L.editar(l.id, { favorito: !l.favorito || undefined })} disabled={ocupado} aria-pressed={!!l.favorito}
                        aria-label={`Favorito: ${rotuloLocal(l)}, ${l.municipio}`} title={l.favorito ? "Tirar dos favoritos" : "Marcar como favorito"}
                        className="grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-secondary">
                        <Star size={16} className={cn(l.favorito && "fill-amber-400 text-amber-600")} />
                      </button>
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => onAbrirLocal(l)}
                          title={`Consultar ${rotuloLocal(l)}, ${l.municipio}`}
                          className="flex max-w-full cursor-pointer items-center gap-1.5 text-left text-sm font-medium text-foreground transition-colors hover:text-sky-700 dark:hover:text-sky-300"
                        >
                          <IconeLocal className="h-4 w-4 shrink-0 text-muted-foreground" />
                          <span className="break-words">{l.apelido || rotuloLocal(l)}</span>
                        </button>
                        <p className="mt-0.5 pl-5.5 text-xs text-muted-foreground">{l.apelido && `${rotuloLocal(l)} · `}{l.municipio} · PR</p>
                        {pausado && <p className="mt-0.5 pl-5.5 text-xs font-medium text-amber-800 dark:text-amber-200">Pausado até {fmtHoraIso(pausado)}</p>}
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
                          onClick={() => { setAvisoTeste(""); void L.alternar(l); }}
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
                        onClick={() => { setAvisoTeste(""); onRemoverLocal(l); }}
                        aria-label={`Remover ${rotuloLocal(l)}, ${l.municipio}`}
                        title="Remover local"
                        className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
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
                              onClick={() => { setAvisoTeste(""); void L.alternar(l, canal); }}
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
                      </div>
                      <div className="flex w-full flex-wrap items-center gap-x-1 sm:pl-3">
                        <button type="button" className={acao} disabled={ocupado} onClick={() => setEditando(l.id)}><Pencil size={14} /> Editar</button>
                        {confirmados.length > 0 && <button type="button" className={acao} disabled={ocupado} onClick={() => setAjustando(l.id)}><SlidersHorizontal size={14} /> Preferências</button>}
                        {confirmados.map(c => <button key={c.canal} type="button" className={acao} onClick={() => void testar(l, c.canal)}><Send size={14} /> Testar {c.canal}</button>)}
                        {confirmados.some(c => c.ativo) && (
                          <select aria-label={`Pausar os avisos de ${rotuloLocal(l)} por um período`} value="" disabled={ocupado} onChange={e => void L.pausarPor(l, Number(e.target.value))}
                            className="h-9 rounded-lg bg-transparent px-1 text-xs font-medium text-blue-700 dark:bg-card dark:text-blue-300">
                            <option value="" disabled>Pausar por…</option><option value="1">1 hora</option><option value="8">8 horas</option><option value="24">1 dia</option><option value="168">7 dias</option>
                          </select>
                        )}
                        {todos.length > 1 && !filtro && <>
                          <button type="button" className={acao} disabled={ocupado} aria-label={`Subir ${rotuloLocal(l)}`} onClick={() => mover(l, -1)}><ArrowUp size={14} /></button>
                          <button type="button" className={acao} disabled={ocupado} aria-label={`Descer ${rotuloLocal(l)}`} onClick={() => mover(l, 1)}><ArrowDown size={14} /></button>
                        </>}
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
                            Desktop {L.desktopLigado(origem.id) ? "ativo" : "pausado"}
                            {doLocal(origem.id).filter(c => c.copiavel).map((c, i) =>
                              <span key={i}> · {c.canal} {c.ativo ? "ativo" : "pausado"}</span>)}
                          </p>
                          <p className="leading-relaxed text-muted-foreground">
                            Somente os canais acima serão aplicados a {rotuloLocal(l)}. Nenhuma mensagem será enviada.
                            {doLocal(origem.id).some(c => !c.copiavel) && " Canais pendentes ou confirmados em outro navegador ficam de fora."}
                          </p>
                          <div className="flex flex-wrap gap-2">
                            <Button type="button" size="sm" disabled={ocupado} onClick={() => { void L.copiar(origem, l); setCopia(null); }}>Copiar configurações</Button>
                            <Button type="button" size="sm" variant="ghost" onClick={() => setCopia(null)}>Cancelar</Button>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
                {!locais.length && <li className="text-sm text-muted-foreground">Nenhum local com esse nome.</li>}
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
      <Conta conta={L.conta} ocupado={ocupado} onSair={() => void L.sair()} />
      {emEdicao && <EditarLocal local={emEdicao} onSalvar={m => L.editar(emEdicao.id, m)} onFechar={() => setEditando(null)} />}
      {emAjuste && <Preferencias nome={emAjuste.apelido || rotuloLocal(emAjuste)} canais={doLocal(emAjuste.id).filter(c => !c.pendente)} ocupado={ocupado}
        onSalvar={(p, canal, tudo) => L.configurar(tudo ? null : emAjuste, p, canal)} onFechar={() => setAjustando(null)} />}
    </section>
  );
}
