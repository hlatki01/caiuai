import { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { Expand, Shrink } from "lucide-react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "@/components/MapaCidade.css";
import { Andamento } from "@/components/Andamento";
import { Button } from "@/components/ui/button";
import { buscarMapaEstado, type DadosMapaEstado, type Servico } from "@/lib/api";
import { contar, fmtHoraCurta, fmtNumero, tituloBairro } from "@/lib/format";
import { ir, slugDe } from "@/lib/rota";
import { cn } from "@/lib/utils";

type Ponto = { chave: string; servico: Servico; origem: "oficial" | "relato" | "radar"; municipio: string; bairro: string; ponto: [number, number]; peso: number;
  inicio: string; previsao: string | null; programada: boolean; consumidores?: number; pessoas?: number; operadora?: string | null };
type Malha = GeoJSON.FeatureCollection<GeoJSON.Geometry, { nome: string }>;

const SERVICOS = [["todos", "Tudo"], ["energia", "Energia"], ["agua", "Água"], ["internet", "Internet"]] as const;
const TIPOS = [["todas", "Todas as situações"], ["agora", "Em andamento"], ["programada", "Programadas"], ["relato", "Relatos de moradores"]] as const;
const NOMES: Record<Servico, string> = { energia: "Energia", agua: "Água", internet: "Internet" };
const FAIXAS = [[1000, 0.8], [200, 0.6], [50, 0.42], [1, 0.24]] as const;
/** Até este zoom, o mapa mostra os municípios; depois, cada interrupção. */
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

  useEffect(() => {
    const ler = () => { if (document.visibilityState === "visible") buscarMapaEstado().then(d => { setDados(d); setErro(false); }).catch(() => setErro(true)); };
    ler();
    fetch("/parana.json").then(r => r.json()).then(setMalha).catch(() => {});
    const id = setInterval(ler, 60_000);
    const aoMudar = () => setTela(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", aoMudar);
    return () => { clearInterval(id); document.removeEventListener("fullscreenchange", aoMudar); };
  }, []);

  const pontos = useMemo(() => (dados ? montar(dados) : []).filter(p => (servico === "todos" || p.servico === servico) &&
    (tipo === "todas" || (tipo === "relato" ? p.origem !== "oficial" : p.origem === "oficial" && p.programada === (tipo === "programada")))), [dados, servico, tipo]);

  /** Energia soma consumidores; os outros contam ocorrências e relatos. */
  const cidades = useMemo(() => {
    const soma = new Map<string, { nome: string; consumidores: number; energia: number; agua: number; relatos: number }>();
    for (const p of pontos) {
      const c = soma.get(p.municipio) ?? { nome: p.municipio, consumidores: 0, energia: 0, agua: 0, relatos: 0 };
      if (p.origem !== "oficial") c.relatos++;
      else if (p.servico === "agua") c.agua++;
      else { c.energia++; c.consumidores += p.consumidores ?? 0; }
      soma.set(p.municipio, c);
    }
    return [...soma.values()].sort((a, b) => b.consumidores - a.consumidores || b.agua + b.relatos - a.agua - a.relatos);
  }, [pontos]);

  useEffect(() => {
    const m = L.map(div.current!, { zoomControl: false, minZoom: 6, maxBounds: L.latLngBounds(PARANA).pad(0.6) }).fitBounds(PARANA);
    mapa.current = m;
    m.getPane("tilePane")!.style.filter = "grayscale(100%) contrast(.84) brightness(1.08)";
    // No zoom 6, do celular com o estado inteiro, a malha já basta e o fundo só atrasaria a página.
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { minZoom: 7, maxZoom: 18, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · Malha IBGE' }).addTo(m);
    L.control.zoom({ zoomInTitle: "Aproximar", zoomOutTitle: "Afastar" }).addTo(m);
    const medida = new ResizeObserver(() => m.invalidateSize());
    medida.observe(div.current!);
    return () => { medida.disconnect(); m.remove(); mapa.current = null; };
  }, []);

  useEffect(() => {
    const m = mapa.current;
    if (!m || !malha) return;
    const por = new Map(cidades.map(c => [c.nome, c]));
    const camada = L.geoJSON(malha, {
      style: f => {
        const n = por.get(f!.properties.nome)?.consumidores ?? 0;
        return { color: "#475569", weight: 0.7, fillColor: n ? "#b45309" : "#94a3b8", fillOpacity: FAIXAS.find(([min]) => n >= min)?.[1] ?? 0.06 };
      },
      onEachFeature: (f, camadaCidade) => {
        const c = por.get(f.properties.nome);
        const texto = document.createElement("span");
        texto.textContent = `${f.properties.nome}: ${c?.energia ? `${fmtNumero(c.consumidores)} consumidores sem energia` : "sem interrupção de energia no filtro"}`;
        camadaCidade.bindTooltip(texto, { sticky: true }).on("click", () => m.fitBounds((camadaCidade as L.Polygon).getBounds(), { maxZoom: 12 }));
      },
    });
    const mostrar = () => { if (m.getZoom() < ZOOM_PONTOS) camada.addTo(m); else camada.remove(); };
    mostrar();
    m.on("zoomend", mostrar);
    return () => { m.off("zoomend", mostrar); camada.remove(); };
  }, [malha, cidades]);

  useEffect(() => {
    const m = mapa.current;
    if (!m) return;
    const camada = L.layerGroup().addTo(m);
    function desenhar() {
      camada.clearLayers();
      // De longe, a energia já aparece na cor do município.
      const visiveis = pontos.filter(p => m!.getZoom() >= ZOOM_PONTOS || p.servico !== "energia" || p.origem !== "oficial");
      for (const itens of agrupar(m!, visiveis.filter(p => m!.getBounds().pad(0.3).contains(p.ponto)))) {
        const p = itens[0];
        const tamanho = itens.length > 9 ? 40 : itens.length > 1 ? 34 : 28;
        const letra = { energia: "E", agua: "A", internet: "I" }[p.servico];
        const nome = `${NOMES[p.servico]}: ${contar(itens.length, "registro", "registros")} perto de ${tituloBairro(p.bairro)}, ${p.municipio}`;
        L.marker(p.ponto, { title: nome, icon: L.divIcon({ className: "", iconSize: [tamanho, tamanho],
          html: `<span style="display:grid;place-items:center;width:100%;height:100%;border-radius:${p.origem === "oficial" ? "50%" : "9px"};background:var(--${p.servico});border:2px solid #fff;color:#fff;font:700 12px system-ui;box-shadow:0 2px 6px #0f172a66">${letra}${itens.length > 1 ? itens.length : ""}</span>` }) })
          .bindPopup(() => {
            const alvo = document.createElement("div");
            const raiz = createRoot(alvo);
            flushSync(() => raiz.render(<ul className="mapa-lista text-sm">{itens.slice(0, 40).map(i => <Ficha key={i.chave} p={i} />)}</ul>));
            m!.once("popupclose", () => setTimeout(() => raiz.unmount()));
            return alvo;
          }, { className: "mapa-detalhes", maxWidth: 340, minWidth: 0 })
          .on("add", e => (e.target as L.Marker).getElement()?.setAttribute("aria-label", nome))
          .addTo(camada);
      }
    }
    desenhar();
    // Só mover dentro da mesma área não pode fechar a janela aberta.
    m.on("zoomend dragend", desenhar);
    return () => { m.off("zoomend dragend", desenhar); camada.remove(); };
  }, [pontos]);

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
    <section className="mx-auto w-full max-w-6xl px-4 py-7 sm:px-8">
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Mapa do Paraná</h1>
      <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-muted-foreground">
        A energia cobre todo o estado. A água aparece só nos endereços acompanhados pelo CaiuAI{dados ? ` (hoje, ${fmtNumero(dados.agua.enderecos)})` : ""}, porque a Sanepar responde por endereço: região sem marca de água não quer dizer abastecimento normal.
      </p>
      <div ref={moldura} className={cn("mt-5 flex flex-col bg-background", tela && "fixed inset-0 z-[60] mt-0 p-3")}>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Serviço" className={campo} value={servico} onChange={e => setServico(e.target.value)}>{SERVICOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
          <select aria-label="Situação" className={campo} value={tipo} onChange={e => setTipo(e.target.value)}>{TIPOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
          <input list="cidades-do-parana" aria-label="Ir para o município" placeholder="Ir para o município" className={cn(campo, "min-w-0 flex-1 basis-44")} value={cidade} onChange={e => irPara(e.target.value)} />
          <datalist id="cidades-do-parana">{nomes.map(n => <option key={n} value={n} />)}</datalist>
          <Button type="button" variant="outline" className="h-10" onClick={() => { setCidade(""); mapa.current?.fitBounds(PARANA); }}>Estado todo</Button>
          <Button type="button" variant="outline" className="h-10" aria-pressed={tela} onClick={() => void alternarTela()}>{tela ? <Shrink /> : <Expand />}{tela ? "Sair da tela cheia" : "Tela cheia"}</Button>
        </div>
        <div ref={div} role="region" aria-label="Mapa de interrupções no Paraná" className={cn("relative isolate z-0 mt-3 overflow-hidden rounded-xl border border-border", tela ? "min-h-0 flex-1" : "h-[62vh] min-h-90")} />
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">Consumidores sem energia:
            {[...FAIXAS].reverse().map(([min, op], i, l) => <span key={min} className="flex items-center gap-1"><i className="size-3.5 rounded-sm border border-slate-500" style={{ background: `color-mix(in srgb, #b45309 ${op * 100}%, white)` }} />{i === l.length - 1 ? `${fmtNumero(min)} ou mais` : `${min} a ${fmtNumero(l[i + 1][0] - 1)}`}</span>)}
          </span>
          {(["energia", "agua", "internet"] as const).map(s => <span key={s} className="flex items-center gap-1.5"><i className="grid size-4.5 place-items-center rounded-full text-[10px] font-bold text-white not-italic" style={{ background: `var(--${s})` }}>{NOMES[s][0] === "Á" ? "A" : NOMES[s][0]}</i>{NOMES[s]}</span>)}
          <span>Quadrado: relato de moradores</span>
        </div>
      </div>

      <div role="status" className="mt-4 text-sm">
        {erro && <p className="font-medium">Não foi possível atualizar o mapa agora.</p>}
        {!dados ? !erro && <p>Carregando interrupções…</p> : <>
          {!dados.energia.ok ? <p className="font-medium">A Copel ainda não respondeu: a energia está sem dados, e não normal.</p>
            : <p className="text-muted-foreground">{dados.energia.atual ? "Copel lida" : "Copel desatualizada, última leitura"} às {fmtHoraCurta(dados.energia.atualizadoEm)}. {contar(pontos.length, "registro", "registros")} com estes filtros.</p>}
        </>}
      </div>

      {cidades.length > 0 && (
        <div className="mt-6 overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-left text-sm tabular-nums">
            <caption className="px-4 py-3 text-left font-semibold">Municípios com registros</caption>
            <thead className="text-xs text-muted-foreground"><tr className="border-t border-border">{["Município", "Consumidores sem energia", "Energia", "Água", "Relatos"].map((t, i) => <th key={t} scope="col" className={cn("px-4 py-2 font-medium", i > 0 && "text-right")}>{t}</th>)}</tr></thead>
            <tbody>
              {cidades.slice(0, 25).map(c => (
                <tr key={c.nome} className="border-t border-border">
                  <th scope="row" className="px-4 py-2 font-medium"><a href={`/${slugDe(c.nome)}`} onClick={e => { e.preventDefault(); ir(`/${slugDe(c.nome)}`); }} className="text-blue-700 hover:underline dark:text-blue-300">{c.nome}</a></th>
                  {[c.consumidores, c.energia, c.agua, c.relatos].map((n, i) => <td key={i} className="px-4 py-2 text-right">{fmtNumero(n)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
          {cidades.length > 25 && <p className="border-t border-border px-4 py-3 text-xs text-muted-foreground">Mostrando 25 de {cidades.length} municípios. Use o campo acima do mapa para ir a qualquer um.</p>}
        </div>
      )}
    </section>
  );
}
