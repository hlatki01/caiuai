// Limites dos municípios (IBGE) e contas de área. Áreas são listas de polígonos; pontos dos anéis vêm como [lon, lat].
import fs from "node:fs";
import path from "node:path";

const MALHA = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "malha_ibge.json"), "utf8"));
/** Folga em graus, uns 500 m: a malha é simplificada. */
const FOLGA = 0.005;

/** "xmin,ymin,xmax,ymax" do município, no formato da consulta por área. */
export function caixaDe(municipio) {
  const pontos = MALHA[municipio].flat();
  const [x, y] = [0, 1].map(i => pontos.map(p => p[i]));
  return [Math.min(...x) - FOLGA, Math.min(...y) - FOLGA, Math.max(...x) + FOLGA, Math.max(...y) + FOLGA].map(n => n.toFixed(4)).join(",");
}

function dentro(lat, lon, aneis) {
  let sim = false;
  for (const anel of aneis) {
    for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) {
      const [[xi, yi], [xj, yj]] = [anel[i], anel[j]];
      if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) sim = !sim;
    }
  }
  return sim;
}
export const naArea = (lat, lon, area) => area.some(poligono => dentro(lat, lon, poligono));

export function centroDe(poligono) {
  const anel = poligono[0];
  return [1, 0].map(i => Number((anel.reduce((t, p) => t + p[i], 0) / anel.length).toFixed(5)));
}

/** Só os polígonos que ficam na cidade: a caixa da consulta também pega os vizinhos. */
export const recortar = (m, area) => area.filter(poligono =>
  poligono[0].some(([lon, lat]) => dentro(lat, lon, MALHA[m.nome])) || m.bairros.some(b => dentro(b.lat, b.lon, poligono)));
