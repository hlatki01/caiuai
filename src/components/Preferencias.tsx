import { useEffect, useState } from "react";
import { Dialogo } from "@/components/Dialogo";
import { Button } from "@/components/ui/button";
import { buscarOperadoras, type Canal, type CanalLocal, type Evento, type Preferencias as Prefs } from "@/lib/api";

const EVENTOS: [Evento, string, string][] = [
  ["falta_energia", "Falta de energia", "Copel registra interrupção no seu bairro ou a até 600 m"],
  ["falta_agua", "Falta de água", "Sanepar registra parada no seu endereço"],
  ["normalizado", "Serviço normalizado", "A interrupção saiu da lista da fonte oficial"],
  ["previsao", "Mudança de previsão", "O horário de retorno foi informado ou mudou"],
  ["programada", "Manutenção programada", "Aviso antecipado e lembretes"],
  ["agravamento", "Interrupção maior", "O número de consumidores afetados cresceu pelo menos 50%"],
  ["comunidade", "Relatos dos vizinhos", "Várias pessoas do bairro relatam falta, ainda sem confirmação oficial"],
  ["falta_internet", "Falha de internet", "Várias pessoas do bairro relatam falha, sem fonte oficial"],
];
const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const INTERVALOS: [number, string][] = [[0, "Sem limite"], [30, "Um aviso a cada 30 min"], [60, "Um aviso por hora"], [180, "Um a cada 3 horas"], [720, "Um a cada 12 horas"], [1440, "Um por dia"]];

const paraHora = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const paraMinuto = (h: string) => { const [a, b] = h.split(":").map(Number); return a * 60 + b; };
const alternar = <T,>(lista: T[], item: T) => (lista.includes(item) ? lista.filter(x => x !== item) : [...lista, item]);

const campo = "mt-1.5 block h-10 w-full rounded-lg border border-border bg-card px-3 text-sm";
const caixa = "size-4 shrink-0 accent-blue-600";

export function Preferencias({ nome, canais, ocupado, onSalvar, onFechar }: {
  nome: string; canais: CanalLocal[]; ocupado: boolean;
  onSalvar: (p: Prefs, canal: Canal | undefined, todos: boolean) => Promise<boolean>; onFechar: () => void;
}) {
  const [canal, setCanal] = useState<Canal>(canais[0].canal);
  const [prefs, setPrefs] = useState<Prefs>(canais[0].preferencias);
  const [alcance, setAlcance] = useState<"canal" | "local" | "todos">("canal");
  const [operadoras, setOperadoras] = useState<{ id: string; nome: string }[]>([]);
  const [erro, setErro] = useState("");
  const mudar = (m: Partial<Prefs>) => setPrefs(p => ({ ...p, ...m }));
  const silencio = prefs.silencioInicio !== null;

  useEffect(() => { buscarOperadoras().then(setOperadoras).catch(() => {}); }, []);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!prefs.dias.length) return setErro("Escolha pelo menos um dia da semana.");
    if (silencio && prefs.silencioInicio === prefs.silencioFim) return setErro("O início e o fim do horário silencioso precisam ser diferentes.");
    setErro("");
    if (await onSalvar(prefs, alcance === "canal" ? canal : undefined, alcance === "todos")) onFechar();
    else setErro("Não foi possível salvar. Tente novamente.");
  }

  return (
    <Dialogo titulo={`Avisos de ${nome}`} onFechar={onFechar}>
      <form onSubmit={salvar} className="space-y-6 text-sm">
        {canais.length > 1 && (
          <label className="block font-medium">Canal
            <select className={campo} value={canal} onChange={e => {
              const novo = canais.find(c => c.canal === e.target.value)!;
              setCanal(novo.canal);
              setPrefs(novo.preferencias);
            }}>
              {canais.map(c => <option key={c.canal}>{c.canal}</option>)}
            </select>
          </label>
        )}

        <fieldset>
          <legend className="font-semibold">Quando avisar</legend>
          <div className="mt-2 divide-y divide-border rounded-xl border border-border">
            {EVENTOS.map(([id, titulo, texto]) => (
              <label key={id} className="flex cursor-pointer items-start gap-3 px-3.5 py-3">
                <input type="checkbox" className={`${caixa} mt-0.5`} checked={prefs.eventos.includes(id)} onChange={() => mudar({ eventos: alternar(prefs.eventos, id) })} />
                <span><span className="block font-medium">{titulo}</span><span className="text-xs text-muted-foreground">{texto}</span></span>
              </label>
            ))}
          </div>
          {prefs.eventos.includes("falta_internet") && (
            <label className="mt-3 block font-medium">Minha operadora
              <select className={campo} value={prefs.operadora ?? ""} onChange={e => mudar({ operadora: e.target.value || null })}>
                <option value="">Qualquer uma</option>
                {operadoras.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}
              </select>
            </label>
          )}
        </fieldset>

        {prefs.eventos.includes("programada") && (
          <fieldset>
            <legend className="font-semibold">Lembrar da manutenção</legend>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
              {[24, 6, 1].map(h => (
                <label key={h} className="flex min-h-8 cursor-pointer items-center gap-2">
                  <input type="checkbox" className={caixa} checked={prefs.lembretes.includes(h)} onChange={() => mudar({ lembretes: alternar(prefs.lembretes, h) })} />
                  {h === 1 ? "1 hora antes" : `${h} horas antes`}
                </label>
              ))}
            </div>
          </fieldset>
        )}

        <fieldset>
          <legend className="font-semibold">Horário silencioso</legend>
          <label className="mt-2 flex min-h-8 cursor-pointer items-center gap-2">
            <input type="checkbox" className={caixa} checked={silencio} onChange={() => mudar(silencio ? { silencioInicio: null, silencioFim: null } : { silencioInicio: 1320, silencioFim: 420 })} />
            Segurar os avisos em parte do dia
          </label>
          {silencio && (
            <div className="mt-2 grid grid-cols-2 gap-3">
              <label>Das<input type="time" required className={campo} value={paraHora(prefs.silencioInicio!)} onChange={e => e.target.value && mudar({ silencioInicio: paraMinuto(e.target.value) })} /></label>
              <label>Até<input type="time" required className={campo} value={paraHora(prefs.silencioFim!)} onChange={e => e.target.value && mudar({ silencioFim: paraMinuto(e.target.value) })} /></label>
            </div>
          )}
          <p className="mt-2 text-xs text-muted-foreground">Ao fim do silêncio, só chega o que ainda estiver valendo.</p>
        </fieldset>

        <fieldset>
          <legend className="font-semibold">Dias da semana</legend>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {DIAS.map((d, i) => (
              <button key={d} type="button" aria-pressed={prefs.dias.includes(i)} onClick={() => mudar({ dias: alternar(prefs.dias, i).sort() })}
                className="min-h-9 min-w-11 rounded-lg border border-border bg-card px-2 text-xs font-medium aria-pressed:border-blue-600 aria-pressed:bg-blue-600 aria-pressed:text-white">{d}</button>
            ))}
          </div>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="font-semibold">Frequência máxima
            <select className={`${campo} font-normal`} value={prefs.intervaloMin} onChange={e => mudar({ intervaloMin: Number(e.target.value) })}>
              {INTERVALOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
          </label>
          <label className="font-semibold">Resumo, às 8h
            <select className={`${campo} font-normal`} value={prefs.resumo} onChange={e => mudar({ resumo: e.target.value as Prefs["resumo"] })}>
              <option value="nenhum">Não enviar</option><option value="diario">Todo dia</option><option value="semanal">Toda segunda-feira</option>
            </select>
          </label>
        </div>

        <label className="block font-semibold">Aplicar em
          <select className={`${campo} font-normal`} value={alcance} onChange={e => setAlcance(e.target.value as typeof alcance)}>
            <option value="canal">Só {canal} neste local</option>
            {canais.length > 1 && <option value="local">Todos os canais deste local</option>}
            <option value="todos">Todos os meus locais e canais</option>
          </select>
        </label>
        {erro && <p role="alert" className="font-medium text-rose-700 dark:text-rose-300">{erro}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onFechar}>Cancelar</Button>
          <Button type="submit" disabled={ocupado}>Salvar preferências</Button>
        </div>
      </form>
    </Dialogo>
  );
}
