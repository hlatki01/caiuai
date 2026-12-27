import { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { ArrowRight, Droplets, Expand, Shrink, Users, Zap } from "lucide-react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "@/components/MapaCidade.css";
import { Andamento } from "@/components/Andamento";
import { Button } from "@/components/ui/button";
import { buscarMapaEstado, type DadosMapaEstado, type Servico } from "@/lib/api";
import { contar, fmtHoraCurta, fmtNumero, tituloBairro } from "@/lib/format";
import { agruparProximos, CORES_DO_GRUPO, criarMapa, iconeDoGrupo } from "@/lib/mapa";
import { ir, slugDe } from "@/lib/rota";
import { cn } from "@/lib/utils";

type Ponto = { chave: string; servico: Servico; origem: "oficial" | "relato" | "radar"; municipio: string; bairro: string; ponto: [number, number]; peso: number;
  inicio: string; previsao: string | null; programada: boolean; consumidores?: number; pessoas?: number; operadora?: string | null };
type Cidade = { nome: string; ponto: [number, number]; registros: number; consumidores: number; energia: number; agua: number; relatos: number };
type Malha = GeoJSON.FeatureCollection<GeoJSON.Geometry, { nome: string }>;

const SERVICOS = [["todos", "Tudo"], ["energia", "Energia"], ["agua", "Água"], ["internet", "Internet"]] as const;
const TIPOS = [["todas", "Todas as situações"], ["agora", "Em andamento"], ["programada", "Programadas"], ["relato", "Relatos de moradores"]] as const;
const NOMES: Record<Servico, string> = { energia: "Energia", agua: "Água", internet: "Internet" };
const FAIXAS = [{ min: 50, texto: "50 ou mais" }, { min: 20, texto: "20 a 49" }, { min: 5, texto: "5 a 19" }, { min: 2, texto: "2 a 4" }, { min: 1, texto: "1 registro" }]
  .map((f, i) => ({ ...f, ...CORES_DO_GRUPO[i] }));
/** Até este zoom, o mapa mostra as cidades; depois, cada interrupção. */
const ZOOM_PONTOS = 9;
const PARANA: L.LatLngBoundsLiteral = [[-26.72, -54.62], [-22.52, -48.02]];
const campo = "h-10 rounded-lg border border-border bg-card px-3 text-sm";
const comecou = (iso: string) => new Date(iso).getTime() <= Date.now();

function montar(d: DadosMapaEstado): Ponto[] {
  const oficiais = (servico: "energia" | "agua") => d[servico].itens.filter(o => o.ponto).map((o): Ponto => ({ ...o, chave: `${servico}${o.id}`, servico, origem: "oficial", ponto: o.ponto!,
    peso: o.consumidores ?? 1, programada: o.programada || !comecou(o.inicio) }));
  const moradores = (origem: "relato" | "radar", lista: (DadosMapaEstado["relatos"][number])[]) => lista.filter(r => r.ponto).map((r, i): Ponto => ({ ...r, chave: `${origem}${i}`, origem, ponto: r.ponto!, peso: r.pessoas,
    previsao: null, programada: false }));
  return [...oficiais("energia"), ...oficiais("agua"), ...moradores("relato", d.relatos), ...moradores("radar", d.radar)];
}

function agrupar(m: L.Map, pontos: Ponto[]) {
  const grupos = new Map<string, Ponto[]>();
  for (const p of pontos) {
    const { x, y } = m.project(p.ponto);
    const chave = `${p.servico}|${Math.round(x / 56)}|${Math.round(y / 56)}`;
    grupos.set(chave, [...(grupos.get(chave) ?? []), p]);
  }
  return [...grupos.values()];
}

function Ficha({ p }: { p: Ponto }) {
  return (
    <li className="space-y-1 border-b border-border px-4 py-3 last:border-0">
      <p className="font-semibold">{tituloBairro(p.bairro)}, {p.municipio}</p>
      <p className="text-xs text-muted-foreground">
        {NOMES[p.servico]} · {p.origem === "oficial" ? (p.programada ? "Programada" : "Fonte oficial") : p.origem === "radar" ? "Muitos relatos ao mesmo tempo" : "Relato de moradores"}
        {p.operadora && ` · ${p.operadora}`}{p.consumidores ? ` · ${fmtNumero(p.consumidores)} consumidores` : ""}{p.pessoas ? ` · ${p.pessoas} ${p.pessoas === 1 ? "pessoa" : "pessoas"}` : ""}
      </p>
      {p.origem === "oficial" && <div className="text-xs"><Andamento inicio={p.inicio} previsao={p.previsao} /></div>}
    </li>
  );
}

function CartaoCidade({ c, aproximar }: { c: Cidade; aproximar: (nome: string) => void }) {
  const linhas = [
    [Zap, "energia", "Energia", contar(c.energia, "interrupção", "interrupções"), c.energia],
    [Droplets, "agua", "Água", contar(c.agua, "interrupção", "interrupções"), c.agua],
    [Users, "internet", "Moradores", contar(c.relatos, "relato", "relatos"), c.relatos],
  ] as const;
  return (
    <article className="border-b border-border p-4 last:border-0">
      <div className="mb-2 flex items-center gap-2 pr-7 text-xs font-semibold" style={{ color: c.consumidores ? "var(--alerta)" : "var(--normal)" }}>
        <span className="size-2 shrink-0 rounded-full bg-current" />
        {c.consumidores ? contar(c.consumidores, "consumidor sem energia", "consumidores sem energia") : "Nenhum consumidor sem energia nestes filtros"}
      </div>
      <h3 className="text-base font-bold leading-snug tracking-tight">{c.nome}</h3>
      <div className="my-3 divide-y divide-border rounded-xl border border-border bg-muted/50 px-3">
        {linhas.filter(l => l[4]).map(([Icone, cor, nome, texto]) => (
          <div key={nome} className="flex flex-wrap items-center justify-between gap-1.5 py-2.5">
            <span className="flex items-center gap-2 text-sm font-semibold"><Icone size={17} style={{ color: `var(--${cor})` }} />{nome}</span>
            <span className="text-xs font-medium text-muted-foreground">{texto}</span>
          </div>
        ))}
      </div>
      <button type="button" onClick={() => ir(`/${slugDe(c.nome)}`)}
        className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700">
        Consultar cidade <ArrowRight size={16} />
      </button>
      <button type="button" onClick={() => aproximar(c.nome)} className="mt-1 w-full cursor-pointer rounded-xl py-2 text-sm font-medium text-blue-700 hover:underline dark:text-blue-300">Ver bairros no mapa</button>
    </article>
  );
}

function CartaoCidades({ cidades, aproximar }: { cidades: Cidade[]; aproximar: () => void }) {
  return (
    <div className="p-4">
      <h3 className="pr-7 text-base font-bold leading-snug tracking-tight">{cidades.length} cidades próximas</h3>
      <ul className="my-3 divide-y divide-border rounded-xl border border-border bg-muted/50 px-3">
        {cidades.map(c => (
          <li key={c.nome}>
            <button type="button" onClick={() => ir(`/${slugDe(c.nome)}`)} className="group flex w-full cursor-pointer items-center justify-between gap-3 py-2.5 text-left">
              <span className="text-sm font-semibold group-hover:underline">{c.nome}</span>
              <span className="shrink-0 text-right text-xs font-medium text-muted-foreground">
                {c.consumidores > 0 && <span className="block" style={{ color: "var(--alerta)" }}>{fmtNumero(c.consumidores)} sem energia</span>}
                {contar(c.registros, "registro", "registros")}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={aproximar} className="w-full cursor-pointer rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700">Aproximar no mapa</button>
    </div>
  );
}

/** Conteúdo React dentro do cartão do mapa, montado só quando ele abre. */
function noCartao(m: L.Map, conteudo: () => React.ReactNode) {
  return () => {
    const alvo = document.createElement("div");
    const raiz = createRoot(alvo);
    flushSync(() => raiz.render(conteudo()));
    m.once("popupclose", () => setTimeout(() => raiz.unmount()));
    return alvo;
  };
}
const CARTAO: L.PopupOptions = { className: "mapa-detalhes", maxWidth: 360, minWidth: 0, autoPanPadding: [12, 12] };

const POR_PAGINA = 25;
/** Todas as cidades com registro nos filtros do mapa, com busca e páginas. */
function ListaDeCidades({ cidades }: { cidades: Cidade[] }) {
  const [busca, setBusca] = useState("");
  const [pedida, setPedida] = useState(1);
  if (!cidades.length) return null;
  const achadas = cidades.filter(c => slugDe(c.nome).includes(slugDe(busca)));
  const paginas = Math.max(1, Math.ceil(achadas.length / POR_PAGINA));
  // Os filtros e a atualização automática podem encurtar a lista.
  const pagina = Math.min(pedida, paginas);
  const inicio = (pagina - 1) * POR_PAGINA;
  return (
    <section aria-labelledby="cidades-com-registros" className="mx-5 mt-4 rounded-xl border border-border bg-card text-sm sm:mx-10">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <h2 id="cidades-com-registros" className="font-semibold">Cidades com problemas</h2>
        <input type="search" aria-label="Buscar cidade na lista" placeholder="Buscar cidade" className={cn(campo, "w-full sm:w-64")} value={busca} onChange={e => { setBusca(e.target.value); setPedida(1); }} />
      </div>
      {achadas.length > 0 && <div className="overflow-x-auto">
        <table aria-labelledby="cidades-com-registros" className="w-full text-left tabular-nums">
          <thead className="text-xs text-muted-foreground"><tr className="border-t border-border">{["Município", "Consumidores sem energia", "Energia", "Água", "Relatos"].map((t, i) => <th key={t} scope="col" className={cn("px-4 py-2 font-medium", i > 0 && "text-right")}>{t}</th>)}</tr></thead>
          <tbody>
            {achadas.slice(inicio, inicio + POR_PAGINA).map(c => (
              <tr key={c.nome} className="border-t border-border">
                <th scope="row" className="px-4 py-2 font-medium"><a href={`/${slugDe(c.nome)}`} onClick={e => { e.preventDefault(); ir(`/${slugDe(c.nome)}`); }} className="text-blue-700 hover:underline dark:text-blue-300">{c.nome}</a></th>
                {[c.consumidores, c.energia, c.agua, c.relatos].map((n, i) => <td key={i} className="px-4 py-2 text-right">{fmtNumero(n)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3">
        <p role="status" className="text-xs text-muted-foreground">{achadas.length ? `${inicio + 1} a ${Math.min(inicio + POR_PAGINA, achadas.length)} de ${contar(achadas.length, "cidade", "cidades")}` : "Nenhuma cidade com problema encontrada nesta busca."}</p>
        {paginas > 1 && <nav aria-label="Páginas da lista de cidades" className="flex items-center gap-2">
          <Button type="button" variant="outline" className="h-10" disabled={pagina === 1} onClick={() => setPedida(pagina - 1)}>Anterior</Button>
          <span className="text-xs">Página {pagina} de {paginas}</span>
          <Button type="button" variant="outline" className="h-10" disabled={pagina === paginas} onClick={() => setPedida(pagina + 1)}>Próxima</Button>
        </nav>}
      </div>
    </section>
  );
}

export default function MapaEstado() {
  const [dados, setDados] = useState<DadosMapaEstado | null>(null);
  const [malha, setMalha] = useState<Malha | null>(null);
  const [erro, setErro] = useState(false);
  const [servico, setServico] = useState<string>("todos");
  const [tipo, setTipo] = useState<string>("todas");
  const [cidade, setCidade] = useState("");
  const [tela, setTela] = useState(false);
  const moldura = useRef<HTMLDivElement>(null);
  const div = useRef<HTMLDivElement>(null);
  const mapa = useRef<L.Map | null>(null);
  const cartaoAberto = useRef(false);

  useEffect(() => {
    // Dados novos redesenham o mapa e fechariam o cartão que a pessoa está lendo.
    const ler = () => { if (document.visibilityState === "visible" && !cartaoAberto.current) buscarMapaEstado().then(d => { setDados(d); setErro(false); }).catch(() => setErro(true)); };
    ler();
    fetch("/parana.json").then(r => r.json()).then(setMalha).catch(() => {});
    const id = setInterval(ler, 60_000);
    const aoMudar = () => setTela(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", aoMudar);
    return () => { clearInterval(id); document.removeEventListener("fullscreenchange", aoMudar); };
  }, []);

  const pontos = useMemo(() => (dados ? montar(dados) : []).filter(p => (servico === "todos" || p.servico === servico) &&
    (tipo === "todas" || (tipo === "relato" ? p.origem !== "oficial" : p.origem === "oficial" && p.programada === (tipo === "programada")))), [dados, servico, tipo]);

  const cidadesSemEnergia = dados?.semEnergia;
  const chaveSemEnergia = cidadesSemEnergia?.map(c => slugDe(c.municipio)).join() ?? "";
  const semEnergia = useMemo(() => new Set(chaveSemEnergia.split(",")), [chaveSemEnergia]);

  /** Energia soma consumidores do que já começou; os outros contam ocorrências e relatos. */
  const cidades = useMemo(() => {
    const soma = new Map<string, Cidade>();
    for (const p of pontos) {
      const c = soma.get(p.municipio) ?? { nome: p.municipio, ponto: [0, 0], registros: 0, consumidores: 0, energia: 0, agua: 0, relatos: 0 };
      if (p.origem !== "oficial") c.relatos++;
      else if (p.servico === "agua") c.agua++;
      else { c.energia++; if (comecou(p.inicio)) c.consumidores += p.consumidores ?? 0; }
      c.ponto = [(c.ponto[0] * c.registros + p.ponto[0]) / (c.registros + 1), (c.ponto[1] * c.registros + p.ponto[1]) / (c.registros + 1)];
      c.registros++;
      soma.set(p.municipio, c);
    }
    return [...soma.values()].sort((a, b) => b.consumidores - a.consumidores || b.agua + b.relatos - a.agua - a.relatos);
  }, [pontos]);

  useEffect(() => {
    const { m } = criarMapa(div.current!, { minZoom: 6 }, " · Malha IBGE");
    m.fitBounds(PARANA).on("popupopen", () => { cartaoAberto.current = true; }).on("popupclose", () => { cartaoAberto.current = false; });
    mapa.current = m;
    const medida = new ResizeObserver(() => m.invalidateSize());
    medida.observe(div.current!);
    return () => { medida.disconnect(); m.remove(); mapa.current = null; };
  }, []);

  useEffect(() => {
    const m = mapa.current;
    if (!m || !malha) return;
    const camada = L.geoJSON(malha, { interactive: false, style: f => ({ color: "#475569", weight: 0.7, opacity: 0.6, fill: semEnergia.has(slugDe(f!.properties.nome)), fillOpacity: 0.3 }) });
    // O contorno é simplificado e, de perto, não bate com as ruas.
    const mostrar = () => { if (m.getZoom() < ZOOM_PONTOS) camada.addTo(m); else camada.remove(); };
    mostrar();
    m.on("zoomend", mostrar);
    return () => { m.off("zoomend", mostrar); camada.remove(); };
  }, [malha, semEnergia]);

  useEffect(() => {
    const m = mapa.current;
    if (!m) return;
    const camada = L.layerGroup().addTo(m);
    function desenhar() {
      camada.clearLayers();
      if (m!.getZoom() < ZOOM_PONTOS) {
        for (const { centro, itens } of agruparProximos(m!, cidades)) {
          const total = itens.reduce((n, c) => n + c.registros, 0);
          const nome = `${itens.length === 1 ? itens[0].nome : `${itens[0].nome} e mais ${contar(itens.length - 1, "cidade", "cidades")}`}: ${contar(total, "registro", "registros")}`;
          L.marker(m!.unproject(centro), { title: nome, icon: iconeDoGrupo(total, FAIXAS.find(f => total >= f.min)!) })
            .bindPopup(noCartao(m!, () => (
              <div className="mapa-lista">
                {itens.length === 1 ? <CartaoCidade c={itens[0]} aproximar={irPara} />
                  : <CartaoCidades cidades={itens} aproximar={() => m!.fitBounds(itens.map(c => c.ponto), { padding: [46, 46], maxZoom: 12 })} />}
              </div>
            )), CARTAO)
            .on("add", e => (e.target as L.Marker).getElement()?.setAttribute("aria-label", nome))
            .addTo(camada);
        }
        return;
      }
      for (const itens of agrupar(m!, pontos.filter(p => m!.getBounds().pad(0.3).contains(p.ponto)))) {
        const p = itens[0];
        const tamanho = itens.length > 9 ? 40 : itens.length > 1 ? 34 : 28;
        const letra = { energia: "E", agua: "A", internet: "I" }[p.servico];
        const nome = `${NOMES[p.servico]}: ${contar(itens.length, "registro", "registros")} perto de ${tituloBairro(p.bairro)}, ${p.municipio}`;
        L.marker(p.ponto, { title: nome, icon: L.divIcon({ className: "", iconSize: [tamanho, tamanho],
          html: `<span style="display:grid;place-items:center;width:100%;height:100%;border-radius:${p.origem === "oficial" ? "50%" : "9px"};background:var(--${p.servico});border:2px solid #fff;color:#fff;font:700 12px system-ui;box-shadow:0 2px 6px #0f172a66">${letra}${itens.length > 1 ? itens.length : ""}</span>` }) })
          .bindPopup(noCartao(m!, () => <ul className="mapa-lista text-sm">{itens.slice(0, 40).map(i => <Ficha key={i.chave} p={i} />)}</ul>), CARTAO)
          .on("add", e => (e.target as L.Marker).getElement()?.setAttribute("aria-label", nome))
          .addTo(camada);
      }
    }
    desenhar();
    // Só mover dentro da mesma área não pode fechar a janela aberta.
    const aoArrastar = () => { if (m.getZoom() >= ZOOM_PONTOS) desenhar(); };
    m.on("zoomend", desenhar).on("dragend", aoArrastar);
    return () => { m.off("zoomend", desenhar).off("dragend", aoArrastar); camada.remove(); };
  }, [pontos, cidades, malha]);

  const nomes = useMemo(() => (malha?.features ?? []).map(f => f.properties.nome).sort((a, b) => a.localeCompare(b)), [malha]);
  function irPara(nome: string) {
    setCidade(nome);
    const f = malha?.features.find(x => slugDe(x.properties.nome) === slugDe(nome));
    if (f) mapa.current?.fitBounds(L.geoJSON(f).getBounds(), { maxZoom: 12 });
  }
  async function alternarTela() {
    if (document.fullscreenElement) return document.exitFullscreen();
    // O iPhone não tem tela cheia para páginas: a moldura ocupa a janela.
    if (moldura.current?.requestFullscreen) await moldura.current.requestFullscreen().catch(() => setTela(t => !t));
    else setTela(t => !t);
  }

  return (
    <section className="w-full bg-card py-5">
      <div className="px-5 sm:px-10">
        <p className="text-xs font-semibold uppercase tracking-widest text-blue-600 dark:text-blue-300">Todo o estado</p>
        <h1 className="mt-1 text-2xl font-semibold">Mapa do Paraná</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Energia da Copel e, em Campo Largo, da Cocel. Água da Sanepar{dados ? `, com ${dados.agua.cidades} de ${dados.agua.total} cidades lidas na última hora` : ""}: cerca de 55 cidades têm serviço próprio de água, e delas não temos dados.
        </p>
      </div>
      <div ref={moldura} className={cn("flex flex-col bg-card", tela && "fixed inset-0 z-[60]")}>
        <div className="my-4 flex flex-wrap items-center gap-2 px-5 text-sm sm:px-10">
          <div className="flex rounded-lg border border-border p-1">
            {SERVICOS.map(([v, t]) => <button key={v} type="button" aria-pressed={v === servico} onClick={() => setServico(v)}
              className="cursor-pointer rounded-md px-3 py-1.5 aria-pressed:bg-blue-700 aria-pressed:text-white">{t}</button>)}
          </div>
          <select aria-label="Situação" className={campo} value={tipo} onChange={e => setTipo(e.target.value)}>{TIPOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
          <input list="cidades-do-parana" aria-label="Ir para o município" placeholder="Ir para o município" className={cn(campo, "min-w-0 flex-1 basis-44 sm:max-w-72")} value={cidade} onChange={e => irPara(e.target.value)} />
          <datalist id="cidades-do-parana">{nomes.map(n => <option key={n} value={n} />)}</datalist>
          <Button type="button" variant="outline" className="h-10" onClick={() => { setCidade(""); mapa.current?.fitBounds(PARANA); }}>Estado todo</Button>
          <Button type="button" variant="outline" className="h-10" aria-pressed={tela} onClick={() => void alternarTela()}>{tela ? <Shrink /> : <Expand />}{tela ? "Sair da tela cheia" : "Tela cheia"}</Button>
        </div>
        <div ref={div} role="region" aria-label="Mapa de interrupções no Paraná" className={cn("relative isolate z-0 w-full overflow-hidden border-y border-border", tela ? "min-h-0 flex-1" : "h-[58vh] min-h-80 max-h-[740px]")} />
        <div className="my-4 flex flex-wrap items-center gap-x-5 gap-y-2 px-5 text-xs font-medium sm:px-10">
          <strong>Registros por grupo</strong>
          {[...FAIXAS].reverse().map(f => <span key={f.cor} className="flex items-center gap-1.5"><i className="size-3 rounded-full" style={{ background: f.cor }} />{f.texto}</span>)}
          <span className="flex items-center gap-1.5"><i className="size-3 border border-slate-600 bg-slate-600/30" />Energia sem dados</span>
          <span className="text-muted-foreground">De perto, cada marca é um bairro: E de energia, A de água, I de internet. Quadrada, relato de moradores.</span>
        </div>
      </div>

      <div role="status" className="px-5 text-sm sm:px-10">
        {erro && <p className="font-medium">Não foi possível atualizar o mapa agora.</p>}
        {!dados ? !erro && <p>Carregando interrupções…</p> : <>
          {!dados.energia.ok ? <p className="font-medium">A Copel ainda não respondeu: a energia está sem dados, e não normal.</p>
            : <p className="text-muted-foreground">{dados.energia.atual ? "Copel lida" : "Copel desatualizada, última leitura"} às {fmtHoraCurta(dados.energia.atualizadoEm)}. {contar(pontos.length, "registro", "registros")} com estes filtros.</p>}
          {!!cidadesSemEnergia?.length && <p className="mt-1 text-muted-foreground">Energia sem dados onde a maioria é de outra empresa: {cidadesSemEnergia.map(c => `${c.municipio} (${c.empresa})`).join(", ")}.</p>}
          {!!dados.semAgua?.length && <details className="mt-1 text-muted-foreground"><summary className="cursor-pointer">Água sem dados em {dados.semAgua.length} cidades que não são da Sanepar</summary><p className="mt-1">{dados.semAgua.join(", ")}.</p></details>}
        </>}
      </div>

      <ListaDeCidades cidades={cidades} />
    </section>
  );
}
