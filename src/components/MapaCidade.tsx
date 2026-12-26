import { createPortal } from "react-dom";
import { ArrowRight, Droplets, Wifi, Zap } from "lucide-react";
import { useLayoutEffect, useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "./MapaCidade.css";
import { buscarMapa, type MapaDados, type Selecao } from "@/lib/api";
import { tituloBairro } from "@/lib/format";

type Local = MapaDados["pontos"][number];
const faixas = [
  { min: 10, texto: "10 ou mais", cor: "#da003b", tamanho: 60 },
  { min: 5, texto: "5 a 9", cor: "#ef4600", tamanho: 52 },
  { min: 2, texto: "2 a 4", cor: "#7c21ed", tamanho: 44 },
  { min: 1, texto: "1 relato", cor: "#0058eb", tamanho: 36 },
  { min: 0, texto: "Só sintomas", cor: "#007967", tamanho: 32 },
];
function bairros(l: Local) {
  return [l.bairro, l.bairroPostal].filter((b,i,a) => b && a.indexOf(b) === i).map(tituloBairro).join(" · ");
}
function contar(l: Local, historico: boolean) {
  return l.servicos.reduce((n,s) => n + s.abertas + (historico ? s.encerradas : 0), 0);
}
function agrupar(m: L.Map, locais: Local[]) {
  const grupos: { centro: L.Point; itens: Local[] }[] = [];
  for (const l of locais) {
    const ponto = m.project(l.ponto);
    const grupo = grupos.find(g => g.centro.distanceTo(ponto) < 72);
    if (!grupo) grupos.push({ centro: ponto, itens: [l] });
    else {
      grupo.centro = grupo.centro.multiplyBy(grupo.itens.length).add(ponto).divideBy(grupo.itens.length + 1);
      grupo.itens.push(l);
    }
  }
  return grupos;
}
function estado(l: Local) {
  if (l.servicos.some(s => s.aberta)) return 0;
  return l.servicos.some(s => s.sintomas.some(v => v.recente)) ? 1 : 2;
}
function nome(l: Local) {
  return l.tipo === "bairro" ? "Bairro " + tituloBairro(l.nome) : l.nome;
}

type Detalhes = { itens: Local[]; alvo: HTMLElement; popup: L.Popup };

function CartaoLocal({ local, historico, consultar }: {
  local: Local; historico: boolean; consultar: (local: Local) => void;
}) {
  const abertas = local.servicos.reduce((n, s) => n + s.abertas, 0);
  return (
    <article className="border-b border-border p-4 last:border-0">
      <div className="mb-2 flex items-center gap-2 pr-7 text-xs font-semibold"
        style={{ color: abertas ? "var(--alerta)" : "var(--normal)" }}>
        <span className="size-2 shrink-0 rounded-full bg-current" />
        {abertas ? (abertas === 1 ? "1 falta em aberto" : abertas + " faltas em aberto") : "Nenhuma falta em aberto"}
      </div>
      <h3 className="text-base font-bold leading-snug tracking-tight">{nome(local)}</h3>
      {local.tipo === "rua" && <div className="mt-0.5 text-xs text-muted-foreground">{bairros(local)}</div>}
      <div className="my-3 divide-y divide-border rounded-xl border border-border bg-muted/50 px-3">
        {local.servicos.map(s => {
          const [Icone, titulo] = ({ agua: [Droplets, "Água"], energia: [Zap, "Energia"], internet: [Wifi, "Internet"] } as const)[s.servico];
          return (
            <div key={s.servico} className="py-2.5">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <Icone size={17} style={{ color: `var(--${s.servico})` }} />
                  {titulo}
                </span>
                <div className="text-right text-xs font-medium">
                  {s.aberta && <div className="text-rose-600 dark:text-rose-300">{s.abertas} em aberto</div>}
                  {historico && s.encerradas > 0 && <div className="text-muted-foreground">
                    {s.encerradas === 1 ? "1 relato encerrado" : s.encerradas + " relatos encerrados"}
                  </div>}
                </div>
              </div>
              {s.sintomas.map(v => (
                <div key={v.rotulo} className="mt-1.5 pl-6 text-xs leading-5 text-muted-foreground">
                  <span className="font-medium text-foreground">{v.rotulo}</span> · {v.total} {v.total === 1 ? "voto" : "votos"}
                  {" · "}{v.recente ? "Últimas 24 h" : v.quando ? "Histórico" : "Sem data"}
                </div>
              ))}
            </div>
          );
        })}
      </div>
      <button type="button" onClick={() => consultar(local)}
        className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700">
        Consultar {local.tipo} <ArrowRight size={16} />
      </button>
    </article>
  );
}

export default function MapaCidade({ municipio, onConsultar }: {
  municipio: string; onConsultar: (s: Selecao) => void;
}) {
  const [detalhes, setDetalhes] = useState<Detalhes | null>(null);
  useLayoutEffect(() => { detalhes?.popup.update(); }, [detalhes]);
  const [dados, setDados] = useState<MapaDados>();
  const [erro, setErro] = useState(false);
  const [semFundo, setSemFundo] = useState(false);
  const [filtro, setFiltro] = useState("todos");
  const [historico, setHistorico] = useState(true);
  const div = useRef<HTMLDivElement>(null);
  const mapa = useRef<L.Map | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    const atualizar = async () => {
      try {
        const resposta = await buscarMapa(municipio, ctrl.signal);
        if (!ctrl.signal.aborted) {
          setDados(d => JSON.stringify(d) === JSON.stringify(resposta) ? d : resposta);
          setErro(false);
        }
      } catch { if (!ctrl.signal.aborted) setErro(true); }
    };
    void atualizar();
    const timer = window.setInterval(atualizar, 60000);
    return () => { ctrl.abort(); clearInterval(timer); };
  }, [municipio]);

  const locais = useMemo(() => (dados?.pontos ?? []).map(l => ({
    ...l, servicos: l.servicos.filter(s => filtro === "todos" || s.servico === filtro)
      .map(s => ({ ...s, sintomas: s.sintomas.filter(v => historico || v.recente) }))
      .filter(s => historico || s.aberta || s.sintomas.length),
  })).filter(l => l.servicos.length && (historico || estado(l) < 2))
    .sort((a,b) => estado(a) - estado(b) || a.bairro.localeCompare(b.bairro)), [dados, filtro, historico]);

  useEffect(() => {
    if (!div.current) return;
    const m = L.map(div.current, { scrollWheelZoom: true, zoomControl: false });
    L.control.zoom({ zoomInTitle: "Aproximar", zoomOutTitle: "Afastar" }).addTo(m);
    mapa.current = m;
    m.getPane("tilePane")!.style.filter = "grayscale(100%) contrast(.84) brightness(1.08)";
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).on("tileerror", () => setSemFundo(true)).on("tileload", () => setSemFundo(false)).addTo(m);
    const resize = new ResizeObserver(() => m.invalidateSize());
    resize.observe(div.current);
    return () => { resize.disconnect(); m.remove(); mapa.current = null; };
  }, []);

  useEffect(() => {
    const m = mapa.current;
    if (!m || !dados) return;
    const layer = L.layerGroup().addTo(m);
    if (locais.length) m.fitBounds(locais.map(l => l.ponto), { padding: [46, 46], maxZoom: 15 });
    else m.setView(dados.centro, 12);
    function desenhar() {
      if (!m) return;
      layer.clearLayers();
      for (const { centro, itens } of agrupar(m, locais)) {
        const total = itens.reduce((n,l) => n + contar(l, historico), 0);
        const abertas = itens.reduce((n,l) => n + l.servicos.reduce((x,s) => x + s.abertas, 0), 0);
        const { tamanho, cor } = faixas.find(f => total >= f.min)!;
        const resumo = total ? (total === 1 ? "1 relato" : total + " relatos") : "Somente sintomas";
        const status = abertas ? abertas + " em aberto" : "Sem falta em aberto";
        const alvo = document.createElement("div");
        const icon = L.divIcon({
          className: "grupo-relatos", popupAnchor: [0, -tamanho / 2 - 4], iconSize: [tamanho, tamanho],
          html: `<span style="display:grid;place-items:center;width:100%;height:100%;border-radius:50%;background:${cor};border:3px solid white;color:white;font:800 16px system-ui;box-shadow:0 0 0 7px ${cor}33,0 4px 12px #0f172a55">${total || "!"}</span>`,
        });
        L.marker(m.unproject(centro), { icon, title: resumo + " · " + status })
          .on("add", e => (e.target as L.Marker).getElement()?.setAttribute("aria-label", resumo + " · " + status))
          .bindPopup(alvo, { className: "mapa-detalhes", maxWidth: 360, minWidth: 0, autoPanPadding: [12, 12] })
          .on("popupopen", e => setDetalhes({ alvo, itens, popup: e.popup }))
          .on("popupclose", () => setDetalhes(d => d?.alvo === alvo ? null : d))
          .addTo(layer);
      }
    }
    desenhar();
    m.on("zoomend", desenhar);
    return () => { m.off("zoomend", desenhar); layer.remove(); };
  }, [locais, dados, historico]);

  const total = locais.reduce((n,l) => n + contar(l, historico), 0);
  const abertas = locais.reduce((n,l) => n + l.servicos.reduce((x,s) => x + s.abertas, 0), 0);

  function consultar(l: Local) {
    onConsultar(l.tipo === "bairro"
      ? { municipio, tipo: "bairro", bairro: l.nome, rua: tituloBairro(l.nome), pontos: [l.ponto] }
      : { municipio, tipo: "rua", rua: l.nome, texto: l.nome });
  }

  return (
    <div className="border-y border-border bg-card py-5">
      {detalhes && createPortal(
        <div className="mapa-lista">
          {detalhes.itens.length > 1 && <div className="border-b border-border px-4 py-3 text-sm font-bold">
            {detalhes.itens.length} locais próximos
          </div>}
          {detalhes.itens.map(l => <CartaoLocal key={l.tipo + l.nome} local={l} historico={historico} consultar={consultar} />)}
        </div>, detalhes.alvo)}
      <div className="px-5 sm:px-10">
      <p className="text-xs font-semibold uppercase tracking-widest text-blue-600 dark:text-blue-300">Comunidade</p>
      <h2 className="mt-1 text-2xl font-semibold">Mapa de {municipio}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{total} {total === 1 ? "relato" : "relatos"} · {abertas} em aberto · {total - abertas} encerrados. Posições aproximadas.</p>
      <div className="my-4 flex flex-wrap items-center justify-between gap-3 text-sm">
        <div className="flex rounded-lg border border-border p-1">
          {Object.entries({ todos: "Tudo", energia: "Energia", agua: "Água", internet: "Internet" }).map(([key,label]) => (
            <button key={key} aria-pressed={key === filtro} onClick={() => setFiltro(key)}
              className="cursor-pointer rounded-md px-3 py-1.5 aria-pressed:bg-blue-700 aria-pressed:text-white">{label}</button>
          ))}
        </div>
        <label className="flex items-center gap-2"><input type="checkbox" checked={historico}
          onChange={e => setHistorico(e.target.checked)} />Incluir histórico e votos sem data</label>
      </div>
      </div>
      <div>
        <div>
          <div ref={div} aria-label={"Mapa de " + municipio} className="relative isolate z-0 h-[58vh] min-h-80 max-h-[740px] w-full overflow-hidden border-y border-border" />
          {semFundo && <p className="mt-2 text-sm">O mapa de fundo não carregou. Consulte a lista de locais.</p>}
          <div className="my-4 flex flex-wrap items-center gap-x-5 gap-y-2 px-5 text-xs font-medium sm:px-10">
            <strong>Relatos por grupo</strong>
            {[...faixas].reverse().map(e => <span key={e.cor} className="flex items-center gap-1.5"><i className="size-3 rounded-full" style={{backgroundColor:e.cor}}/>{e.texto}</span>)}
          </div>
        </div>
        <div className="grid gap-3 px-5 text-sm sm:grid-cols-2 sm:px-10 lg:grid-cols-3 xl:grid-cols-4">
          {erro && <p role="alert">Falha ao atualizar os relatos.</p>}
          {!erro && !dados && <p>Carregando relatos…</p>}
          {dados && !locais.length && <p>Nenhum relato com esses filtros.</p>}
          {locais.map(l => (
            <article key={l.tipo + l.nome} className="rounded-xl border border-border bg-muted/40 p-4">
              <button className="cursor-pointer text-left font-semibold hover:underline" onClick={() => mapa.current?.setView(l.ponto,16)}>
                {nome(l)}
              </button>
              {l.tipo === "rua" && <p className="text-xs text-muted-foreground">{bairros(l)}</p>}
              {l.servicos.map(s => <div key={s.servico} className="mt-3 text-xs leading-5">
                <strong>{s.servico === "agua" ? "Água" : s.servico === "internet" ? "Internet" : "Energia"}</strong>
                {s.aberta && <span className="font-semibold text-rose-600"> · Falta em aberto</span>}
                {s.sintomas.map(v => <p key={v.rotulo}>{v.rotulo} ({v.total}) · {v.recente ? "Recente" : v.quando ? "Histórico" : "Sem data"}</p>)}
                {historico && s.encerradas > 0 && <p className="text-muted-foreground">Relatos encerrados · {s.encerradas}</p>}
              </div>)}
              <button onClick={() => consultar(l)} className="mt-3 cursor-pointer font-medium text-sky-700 dark:text-sky-300">Consultar {l.tipo} →</button>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
