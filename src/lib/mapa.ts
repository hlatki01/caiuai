import L from "leaflet";

/** Do maior para o menor: o círculo cresce e muda de cor com a quantidade. */
export const CORES_DO_GRUPO = [
  { cor: "#da003b", tamanho: 60 },
  { cor: "#c2410c", tamanho: 52 },
  { cor: "#7c21ed", tamanho: 44 },
  { cor: "#0058eb", tamanho: 36 },
  { cor: "#007967", tamanho: 32 },
];

/** Junta o que ficaria sobreposto no zoom atual. */
export function agruparProximos<T extends { ponto: [number, number] }>(m: L.Map, itens: T[]) {
  const grupos: { centro: L.Point; itens: T[] }[] = [];
  for (const item of itens) {
    const ponto = m.project(item.ponto);
    const grupo = grupos.find(g => g.centro.distanceTo(ponto) < 72);
    if (!grupo) grupos.push({ centro: ponto, itens: [item] });
    else {
      grupo.centro = grupo.centro.multiplyBy(grupo.itens.length).add(ponto).divideBy(grupo.itens.length + 1);
      grupo.itens.push(item);
    }
  }
  return grupos;
}

export function iconeDoGrupo(texto: string | number, { cor, tamanho }: { cor: string; tamanho: number }) {
  return L.divIcon({
    className: "grupo-relatos", popupAnchor: [0, -tamanho / 2 - 4], iconSize: [tamanho, tamanho],
    html: `<span style="display:grid;place-items:center;width:100%;height:100%;border-radius:50%;background:${cor};border:3px solid white;color:white;font:800 ${String(texto).length > 3 ? 13 : 16}px system-ui;box-shadow:0 0 0 7px ${cor}33,0 4px 12px #0f172a55">${texto}</span>`,
  });
}

/** O estado inteiro na tela do celular (zoom 6) usa cópias cinza e leves em public/fundo, para não esperar outro site. */
class Fundo extends L.TileLayer {
  getTileUrl(c: L.Coords) {
    return c.z === 6 && c.x >= 21 && c.x <= 24 && c.y >= 34 && c.y <= 38 ? `/fundo/6-${c.x}-${c.y}.webp` : super.getTileUrl(c);
  }
}

/** Mapa com o fundo cinza do CaiuAI. */
export function criarMapa(div: HTMLElement, opcoes: L.MapOptions, creditos = "") {
  const m = L.map(div, { zoomControl: false, ...opcoes });
  L.control.zoom({ zoomInTitle: "Aproximar", zoomOutTitle: "Afastar" }).addTo(m);
  m.getPane("tilePane")!.style.filter = "grayscale(100%) contrast(.84) brightness(1.08)";
  const fundo = new Fundo("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19, attribution: `&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>${creditos}`,
  }).addTo(m);
  return { m, fundo };
}
