// Responde como o mapa da Sanepar: só as paradas cuja área toca a caixa pedida, 20 por vez.
export const quadrado = (lat, lon, d = 0.003) => [[lon - d, lat - d], [lon + d, lat - d], [lon + d, lat + d], [lon - d, lat + d], [lon - d, lat - d]];
const IRATI = quadrado(-25.4672, -50.6511);

/** `area` é o anel da parada; sem ela, a parada fica no endereço de Irati usado nos testes. */
export function sanepar(url, paradas) {
  const q = new URL(url).searchParams;
  const [x1, y1, x2, y2] = q.get("geometry").split(",").map(Number);
  const inicio = Number(q.get("resultOffset"));
  const achadas = paradas.map(({ area = IRATI, ...attributes }) => ({ attributes, geometry: { rings: [area] } }))
    .filter(f => f.geometry.rings[0].some(([x, y]) => x >= x1 && x <= x2 && y >= y1 && y <= y2));
  return { features: achadas.slice(inicio, inicio + 20), exceededTransferLimit: achadas.length > inicio + 20 };
}
/** Painel da Cocel recém-atualizado. */
export const cocel = ocorrencias => ({ DataUltimaAtualizacao: new Date(Date.now() - 3 * 3600000).toISOString().replace(/(\d+)-(\d+)-(\d+)T(\d+:\d+:\d+).*/, "$3/$2/$1 $4"),
  Ocorrencias: ocorrencias });
