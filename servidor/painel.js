// Visão do estado inteiro: indicadores e mapa. A energia cobre o Paraná; a água, só os endereços acompanhados.
import { consulta, uma } from "./banco.js";
import { energiaAberta, energiaAtual, energiaAtualizadaEm } from "./coleta.js";
import { radarAberto, VALIDADE_RELATO } from "./comunidade.js";
import { MUNICIPIOS } from "./enderecos.js";
import { compacto } from "./util.js";

/** Guarda o resultado por alguns segundos: a página inicial é a mais visitada. */
function memorizar(ms, montar) {
  let em = 0;
  let valor;
  return () => {
    if (Date.now() - em > ms) {
      em = Date.now();
      valor = montar();
      valor.catch(() => { em = 0; });
    }
    return valor;
  };
}
const VALIDADE = Number(process.env.COLETA_ENERGIA_MS) ? 200 : 20_000;

const emCurso = o => new Date(o.inicio) <= new Date();
const aguaAberta = () => consulta("select * from ocorrencias where servico = 'agua' and fim is null");
const relatosAbertos = () => consulta(`select r.municipio, r.bairro, r.servico, o.nome as operadora, count(distinct c.dispositivo) as pessoas, min(r.inicio) as inicio
  from relatos r join relato_confirmacoes c on c.relato_id = r.id left join operadoras o on o.id = r.operadora
  where r.fim is null and not r.oculto and r.bairro is not null and c.em > now() - interval '${VALIDADE_RELATO}' group by 1, 2, 3, 4`);

async function estadoDaAgua() {
  const fonte = await uma("select ultima_ok, ultima_ok > now() - interval '40 minutes' as atual from fontes where fonte = 'sanepar'");
  const { n } = await uma("select count(distinct pontos::text) as n from inscricoes where confirmado and ativo");
  return { enderecos: n, atualizadoEm: fonte?.ultima_ok ?? null, atual: !!fonte?.atual };
}

export const painel = memorizar(VALIDADE, async () => {
  const [agua, fonteAgua, relatos, radar] = await Promise.all([aguaAberta(), estadoDaAgua(),
    uma("select count(*) as n from relato_confirmacoes c join relatos r on r.id = c.relato_id where c.em > now() - interval '24 hours' and not r.oculto"), radarAberto()]);
  const energia = energiaAberta().filter(emCurso);
  const ativasAgua = agua.filter(o => o.situacao !== 1 || emCurso(o));
  return {
    energia: { ok: !!energiaAtualizadaEm(), atual: energiaAtual(), atualizadoEm: energiaAtualizadaEm(), interrupcoes: new Set(energia.map(o => o.codigo)).size,
      consumidores: energia.reduce((t, o) => t + (o.consumidores ?? 0), 0), municipios: new Set(energia.map(o => o.municipio)).size },
    agua: { ...fonteAgua, interrupcoes: new Set(ativasAgua.map(o => `${o.codigo}|${o.municipio}`)).size, programadas: agua.length - ativasAgua.length },
    relatos24h: relatos.n,
    radar,
  };
});

const pontoDoBairro = (municipio, bairro) => {
  const m = MUNICIPIOS.find(x => x.nome === municipio);
  const b = m?.bairros.find(x => compacto(x.bairro) === compacto(bairro));
  return b ? [b.lat, b.lon] : m ? [m.lat, m.lon] : null;
};
const centro = pontos => [0, 1].map(i => Number((pontos.reduce((t, p) => t + p[i], 0) / pontos.length).toFixed(5)));

export const mapaDoEstado = memorizar(VALIDADE, async () => {
  const [agua, relatos, radar, fonteAgua] = await Promise.all([aguaAberta(), relatosAbertos(), radarAberto(), estadoDaAgua()]);
  const publica = o => ({ id: o.id, municipio: o.municipio, bairro: o.bairro, consumidores: o.consumidores ?? undefined, inicio: o.inicio, previsao: o.previsao,
    programada: o.programada || o.situacao === 1, equipe: o.equipe ?? undefined, situacao: o.situacao ?? undefined });
  return {
    energia: { ok: !!energiaAtualizadaEm(), atual: energiaAtual(), atualizadoEm: energiaAtualizadaEm(),
      itens: energiaAberta().map(o => ({ ...publica(o), ponto: o.pontos.length ? centro(o.pontos) : pontoDoBairro(o.municipio, o.bairro) })) },
    // O ponto é o do bairro, nunca o do endereço acompanhado.
    agua: { ...fonteAgua, itens: agua.map(o => ({ ...publica(o), ponto: pontoDoBairro(o.municipio, o.bairro) })) },
    relatos: relatos.map(r => ({ ...r, ponto: pontoDoBairro(r.municipio, r.bairro) })),
    radar: radar.map(r => ({ ...r, ponto: pontoDoBairro(r.municipio, r.bairro) })),
  };
});
