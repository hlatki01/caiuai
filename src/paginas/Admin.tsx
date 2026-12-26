import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { PainelDeAcessos, type Acessos } from "./AdminAcessos";
import { PainelDeEnvios, type Envios } from "./AdminEnvios";
import { marcarAdmin } from "@/lib/admin";
import { getJson, postJson } from "@/lib/api";
import { fmtDecorrido, fmtDuracao, fmtHoraIso, fmtNumero, tituloBairro } from "@/lib/format";

type Eu = { nome: string; papel: "admin" | "moderador" };
type Linha = Record<string, string | number | boolean | null>;
type Agir = (acao: string, dados: object, confirmar?: string) => Promise<void>;
type Resumo = {
  fontes: { fonte: string; ultima_ok: string | null; falhas_seguidas: number; duracao_ms: number; erro: string | null }[];
  fila: { canal: string; status: string; n: number }[]; inscricoes: { canal: string; ativas: number; pausadas: number; pendentes: number }[];
  ocorrencias: number; contas: number; radar: number; operadoras: number; banco: number; memoria: number; desde: string;
  backup: { em?: string; bytes?: number } | string | null; email: boolean; whatsapp: boolean;
};
type Configuracoes = { radar: number; padrao: Record<string, string>; titulos: Record<string, string> };

const ABAS = [["resumo", "Visão geral"], ["acessos", "Acessos"], ["envios", "Envios"], ["avisos", "Avisos"], ["relatos", "Relatos"], ["operadoras", "Operadoras"], ["configuracoes", "Configurações"], ["auditoria", "Registro"]] as const;
const campo = "mt-1.5 block h-10 w-full rounded-lg border border-border bg-card px-3 text-sm font-normal";
const CANAL: Record<string, string> = { email: "E-mail", whatsapp: "WhatsApp", push: "Notificação" };
const mega = (b: number) => `${fmtNumero(Math.round(b / 1048576))} MB`;

function Entrar({ onEntrar }: { onEntrar: (eu: Eu) => void }) {
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const dados = Object.fromEntries(new FormData(e.currentTarget));
    setEnviando(true);
    setErro("");
    try { onEntrar(await postJson<Eu>("/api/admin/entrar", dados)); } catch (x) { setErro((x as Error).message); } finally { setEnviando(false); }
  }
  return (
    <form onSubmit={e => void enviar(e)} className="w-full max-w-sm space-y-4 rounded-xl border border-border bg-card p-6 text-sm font-medium">
      <h1 className="text-xl font-semibold">Administração</h1>
      <label className="block">Nome<input name="nome" required autoComplete="username" className={campo} /></label>
      <label className="block">Senha<input name="senha" type="password" required autoComplete="current-password" className={campo} /></label>
      {erro && <p role="alert" className="text-rose-700 dark:text-rose-300">{erro}</p>}
      <Button type="submit" className="h-10 w-full" disabled={enviando}>Entrar</Button>
    </form>
  );
}

function Tabela({ titulo, colunas, linhas }: { titulo: string; colunas: string[]; linhas: { chave: string | number; celulas: ReactNode[] }[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full text-left text-sm">
        <caption className="px-4 py-3 text-left font-semibold">{titulo}</caption>
        <thead className="text-xs text-muted-foreground"><tr className="border-t border-border">{colunas.map(c => <th key={c} scope="col" className="px-4 py-2 font-medium">{c}</th>)}</tr></thead>
        <tbody>
          {linhas.map(l => <tr key={l.chave} className="border-t border-border align-top">{l.celulas.map((c, i) => <td key={i} className="px-4 py-2.5">{c}</td>)}</tr>)}
          {!linhas.length && <tr className="border-t border-border"><td colSpan={colunas.length} className="px-4 py-4 text-muted-foreground">Nada por aqui.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function VisaoGeral({ d }: { d: Resumo }) {
  const backup = typeof d.backup === "string" ? { em: d.backup } : d.backup;
  const atrasado = !backup?.em || Date.now() - new Date(backup.em).getTime() > 26 * 3600000;
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-3 text-sm lg:grid-cols-4">
        {[["Ocorrências abertas", fmtNumero(d.ocorrencias)], ["Contas", fmtNumero(d.contas)], ["Radar aberto", fmtNumero(d.radar)], ["Operadoras a aprovar", fmtNumero(d.operadoras)],
          ["Banco", mega(d.banco)], ["Memória", mega(d.memoria)], ["No ar há", fmtDecorrido(d.desde)], ["Última cópia", backup?.em ? `${fmtHoraIso(backup.em)}${atrasado ? " · atrasada" : ""}` : "Nenhuma registrada"]]
          .map(([k, v]) => <div key={k} className="rounded-xl border border-border bg-card p-4"><dt className="text-xs text-muted-foreground">{k}</dt><dd className="mt-1 text-lg font-semibold">{v}</dd></div>)}
      </dl>
      <Tabela titulo="Fontes" colunas={["Fonte", "Última leitura boa", "Falhas seguidas", "Duração", "Erro"]}
        linhas={d.fontes.map(f => ({ chave: f.fonte, celulas: [({ copel: "Copel", cocel: "Cocel" } as Record<string, string>)[f.fonte] ?? "Sanepar", fmtHoraIso(f.ultima_ok) ?? "Nunca", f.falhas_seguidas, fmtDuracao(f.duracao_ms).replace("menos de 1 min", `${f.duracao_ms} ms`), f.erro ?? "Nenhum"] }))} />
      <Tabela titulo="Inscrições" colunas={["Canal", "Ativas", "Pausadas", "Pendentes"]} linhas={d.inscricoes.map(i => ({ chave: i.canal, celulas: [CANAL[i.canal], i.ativas, i.pausadas, i.pendentes] }))} />
      <Tabela titulo="Avisos dos últimos 7 dias" colunas={["Canal", "Situação", "Quantidade"]} linhas={d.fila.map(f => ({ chave: f.canal + f.status, celulas: [CANAL[f.canal], f.status, f.n] }))} />
      <p className="text-sm text-muted-foreground">E-mail {d.email ? "configurado" : "não configurado"} · WhatsApp {d.whatsapp ? "configurado" : "não configurado"}</p>
    </div>
  );
}

function Relatos({ linhas, agir }: { linhas: Linha[]; agir: Agir }) {
  return <Tabela titulo="Relatos recentes" colunas={["Quando", "Local", "Relato", "Pessoas", "Ações"]} linhas={linhas.map(r => ({
    chave: String(r.id), celulas: [fmtHoraIso(String(r.inicio)), `${tituloBairro(String(r.local ?? "Sem local"))}, ${r.municipio ?? ""}`,
      `${r.servico}${r.operadora ? ` · ${r.operadora}` : ""}${r.fim ? " · encerrado" : ""}${r.oculto ? " · oculto" : ""}`, `${r.pessoas} · ${r.contestacoes} contestam`,
      <span className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => void agir(r.oculto ? "mostrar" : "ocultar", { id: r.id })}>{r.oculto ? "Mostrar" : "Ocultar"}</Button>
        <Button size="sm" variant="outline" onClick={() => void agir("bloquear", { id: r.id }, "Bloquear o aparelho que abriu este relato? Ele não poderá mais relatar.")}>Bloquear autor</Button>
      </span>],
  }))} />;
}

function Operadoras({ linhas, agir }: { linhas: Linha[]; agir: Agir }) {
  const [nomes, setNomes] = useState<Record<string, string>>({});
  return <Tabela titulo="Operadoras" colunas={["Nome", "Situação", "Ações"]} linhas={linhas.map(o => {
    const id = String(o.id);
    const nome = nomes[id] ?? String(o.nome);
    return { chave: id, celulas: [<input aria-label={`Nome de ${o.nome}`} maxLength={60} value={nome} onChange={e => setNomes(n => ({ ...n, [id]: e.target.value }))} className="h-9 w-full min-w-40 rounded-lg border border-border bg-card px-2" />,
      o.aprovada ? "Na lista" : "Aguardando", <span className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => void agir("aprovar_operadora", { id, nome })}>{o.aprovada ? "Salvar nome" : "Aprovar"}</Button>
        {!o.aprovada && <Button size="sm" variant="outline" onClick={() => void agir("recusar_operadora", { id })}>Recusar</Button>}
      </span>] };
  })} />;
}

function Configurar({ d, agir }: { d: Configuracoes; agir: Agir }) {
  const [radar, setRadar] = useState(d.radar);
  const [titulos, setTitulos] = useState(d.titulos);
  return (
    <div className="grid items-start gap-4 text-sm lg:grid-cols-2">
      <form onSubmit={e => { e.preventDefault(); void agir("titulos", { titulos }); }} className="space-y-3 rounded-xl border border-border bg-card p-5">
        <h2 className="font-semibold">Títulos dos avisos</h2>
        <p className="text-muted-foreground">Em branco, vale o texto padrão.</p>
        {Object.entries(d.padrao).map(([k, padrao]) => <label key={k} className="block font-medium">{padrao}<input className={campo} maxLength={80} value={titulos[k] ?? ""} placeholder={padrao} onChange={e => setTitulos(t => ({ ...t, [k]: e.target.value }))} /></label>)}
        <Button type="submit">Salvar títulos</Button>
      </form>
      <form onSubmit={e => { e.preventDefault(); void agir("radar", { minimo: radar }); }} className="space-y-3 rounded-xl border border-border bg-card p-5">
        <h2 className="font-semibold">Radar da comunidade</h2>
        <label className="block font-medium">Pessoas no mesmo bairro em uma hora<input type="number" min={2} max={100} required className={campo} value={radar} onChange={e => setRadar(Number(e.target.value))} /></label>
        <Button type="submit">Salvar</Button>
      </form>
    </div>
  );
}

export default function Admin() {
  const [eu, setEu] = useState<Eu | null>(null);
  const [pronto, setPronto] = useState(false);
  const [aba, setAba] = useState<string>("resumo");
  const [dados, setDados] = useState<{ aba: string; dados: unknown } | null>(null);
  const [aviso, setAviso] = useState("");
  const [dias, setDias] = useState(7);

  function aceitar(e: Eu) {
    marcarAdmin(e.papel === "admin");
    setAba(e.papel === "admin" ? "resumo" : "relatos");
    setEu(e);
  }
  useEffect(() => { getJson<Eu>("/api/admin/eu").then(aceitar).catch(() => {}).finally(() => setPronto(true)); }, []);
  const carregar = useCallback(() => getJson<{ dados: unknown }>(`/api/admin/${aba}${["acessos", "envios"].includes(aba) ? `?dias=${dias}` : ""}`).then(r => setDados({ aba, dados: r.dados })), [aba, dias]);
  useEffect(() => {
    if (!eu) return;
    setAviso("");
    carregar().catch(e => { setAviso((e as Error).message); getJson("/api/admin/eu").catch(() => setEu(null)); });
  }, [eu, carregar]);

  // Os números de acesso e de envio se atualizam sozinhos enquanto a aba está à vista.
  useEffect(() => {
    if (!eu || !["acessos", "envios"].includes(aba)) return;
    const id = setInterval(() => { if (document.visibilityState === "visible") carregar().catch(() => {}); }, 60_000);
    return () => clearInterval(id);
  }, [eu, aba, carregar]);

  const agir: Agir = async (acao, corpo, confirmar) => {
    if (confirmar && !window.confirm(confirmar)) return;
    try {
      await postJson(`/api/admin/${acao}`, corpo);
      setAviso("Alteração salva.");
      await carregar();
    } catch (e) {
      setAviso((e as Error).message);
    }
  };
  if (!pronto) return <p className="m-auto">Carregando…</p>;
  if (!eu) return <div className="flex flex-1 items-center justify-center p-4"><Entrar onEntrar={aceitar} /></div>;
  const d = dados?.aba === aba ? dados.dados : null;
  const abas = eu.papel === "admin" ? ABAS : ABAS.filter(([a]) => ["relatos", "operadoras"].includes(a));
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-7 sm:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Administração</h1>
        <p className="flex items-center gap-3 text-sm text-muted-foreground">{eu.nome} · {eu.papel}
          <Button variant="outline" size="sm" onClick={() => void postJson("/api/admin/sair", {}).finally(() => { marcarAdmin(false); setEu(null); setDados(null); })}>Sair</Button></p>
      </div>
      <nav aria-label="Seções da administração" className="mt-5 flex flex-wrap gap-1.5">
        {abas.map(([a, t]) => <button key={a} type="button" aria-current={a === aba ? "page" : undefined} onClick={() => setAba(a)}
          className="min-h-9 rounded-lg px-3 text-sm font-medium hover:bg-secondary aria-[current=page]:bg-blue-700 aria-[current=page]:text-white">{t}</button>)}
      </nav>
      <p role="status" className="my-3 min-h-5 text-sm font-medium">{aviso}</p>
      {aba === "acessos" ? <PainelDeAcessos d={d as Acessos | null} dias={dias} setDias={setDias} />
        : aba === "envios" ? <PainelDeEnvios d={d as Envios | null} dias={dias} setDias={setDias} />
        : !d ? <p className="text-sm">Carregando…</p>
        : aba === "resumo" ? <VisaoGeral d={d as Resumo} />
        : aba === "relatos" ? <Relatos linhas={d as Linha[]} agir={agir} />
        : aba === "operadoras" ? <Operadoras linhas={d as Linha[]} agir={agir} />
        : aba === "configuracoes" ? <Configurar d={d as Configuracoes} agir={agir} />
        : aba === "auditoria" ? <Tabela titulo="Quem fez o quê, no último ano" colunas={["Quando", "Quem", "Ação", "Detalhe"]} linhas={(d as Linha[]).map((l, i) => ({ chave: i, celulas: [fmtHoraIso(String(l.em)), l.admin, String(l.acao).replaceAll("_", " "), <code className="text-xs break-all">{JSON.stringify(l.detalhe)}</code>] }))} />
        : <Tabela titulo="Avisos na fila ou com falha" colunas={["Criado", "Aviso", "Destino", "Situação", "Ações"]} linhas={(d as Linha[]).map(a => ({
          chave: Number(a.id), celulas: [fmtHoraIso(String(a.criado_em)), `${a.titulo} · ${a.municipio}`, `${CANAL[String(a.canal)]} ${a.destino}`, `${a.status}, ${a.tentativas} tentativas${a.erro ? `: ${a.erro}` : ""}`,
            <span className="flex flex-wrap gap-2">
              {a.status === "falhou" && <Button size="sm" onClick={() => void agir("reprocessar", { id: a.id }, "Reenviar esta mensagem de verdade para a pessoa?")}>Reenviar</Button>}
              {a.status !== "enviando" && <Button size="sm" variant="outline" onClick={() => void agir("cancelar", { id: a.id })}>Cancelar</Button>}
            </span>],
        }))} />}
    </div>
  );
}
