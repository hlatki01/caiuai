// Contagem de visitas do próprio site e os números da aba Acessos da administração.
import crypto from "node:crypto";
import { consulta, uma } from "./banco.js";
import { acharMunicipio, municipioPorSlug } from "./enderecos.js";
import { ipDe } from "./http.js";
import { partesLocais } from "./estatisticas.js";
import { publicUrl } from "./envio.js";

const DIA = 86400000;
const FUSO = "America/Sao_Paulo";
const FIXAS = ["mapa", "ranking", "privacidade", "termos"];
const SERVICOS = ["energia", "agua", "internet"];
const ROBOS = /bot|crawl|spider|slurp|headless|lighthouse|preview|curl|wget|python|http/i;
export const PERIODOS = [1, 7, 30, 90, 365];

/* --------------------------------- Registro ------------------------------- */

let atual = { dia: "", segredo: null };
/** O segredo só existe na memória e muda todo dia: depois disso, nem nós ligamos o código a um IP. Reiniciar o servidor recomeça a contagem do dia. */
function codigoDoVisitante(req) {
  const { dia } = partesLocais(new Date());
  if (atual.dia !== dia) atual = { dia, segredo: crypto.randomBytes(32) };
  return crypto.createHmac("sha256", atual.segredo).update(`${ipDe(req)}|${req.headers["user-agent"]}`).digest("hex").slice(0, 24);
}

/** Tipo da página e cidade. O bairro e a rua nunca são guardados. Nulo se o endereço não existe no site. */
export function paginaDoCaminho(caminho) {
  const partes = String(caminho).slice(0, 200).split("/").filter(Boolean);
  if (!partes.length) return { pagina: "inicio", municipio: null };
  if (partes.length === 1 && FIXAS.includes(partes[0])) return { pagina: partes[0], municipio: null };
  if (SERVICOS.includes(partes[0])) partes.shift();
  const m = partes.length && partes.length <= 2 ? municipioPorSlug(partes[0]) : null;
  return m && { pagina: partes[1] ? "bairro" : "cidade", municipio: m.nome };
}

export function aparelhoDe(ua) {
  if (/iPad|Tablet|Android(?!.*Mobile)/i.test(ua)) return "tablet";
  return /Mobi|iPhone/i.test(ua) ? "celular" : "computador";
}

export async function registrarAcesso(req, dados) {
  const ua = req.headers["user-agent"] || "";
  if (!ua || ROBOS.test(ua)) return;
  const consultou = dados.tipo === "consulta";
  const destino = consultou ? { pagina: "inicio", municipio: acharMunicipio(String(dados.municipio || ""))?.nome } : paginaDoCaminho(dados.caminho ?? "");
  if (!destino || (consultou && !destino.municipio)) return;
  const origem = /^[a-z0-9.-]{3,80}$/i.test(dados.origem || "") && dados.origem !== new URL(publicUrl()).hostname ? dados.origem.toLowerCase().replace(/^www\./, "") : null;
  await consulta("insert into acessos (tipo, pagina, municipio, origem, aparelho, instalado, visitante) values ($1, $2, $3, $4, $5, $6, $7)",
    [consultou ? "consulta" : "pagina", destino.pagina, destino.municipio, origem, aparelhoDe(ua), dados.instalado === true, codigoDoVisitante(req)]);
}

/* ---------------------------------- Números ------------------------------- */

const totais = (de, ate) => uma(`select count(distinct visitante) as visitantes, count(*) filter (where tipo = 'pagina') as paginas, count(*) filter (where tipo = 'consulta') as consultas,
    count(distinct visitante) filter (where tipo = 'consulta') as consultaram,
    (select count(*) from inscricoes where confirmado_em >= $1 and confirmado_em < $2) as inscricoes,
    (select count(*) from relatos where inicio >= $1 and inicio < $2 and not oculto) as relatos
  from acessos where em >= $1 and em < $2`, [de, ate]);

export async function numerosDeAcesso(pedido) {
  const dias = PERIODOS.includes(Number(pedido)) ? Number(pedido) : 7;
  const agora = new Date();
  // Dias inteiros no horário de Brasília, contando hoje; em 24 horas, a janela é corrida.
  const { de } = dias === 1 ? { de: new Date(agora - DIA) }
    : await uma(`select (date_trunc('day', now() at time zone '${FUSO}') - make_interval(days => $1)) at time zone '${FUSO}' as de`, [dias - 1]);
  const { desde } = await uma("select min(em) as desde from acessos");
  const antes = [new Date(de - dias * DIA), new Date(agora - dias * DIA)];
  // No máximo 31 barras por gráfico, para caber no celular.
  const passo = { 1: "hour", 90: "week", 365: "month" }[dias] ?? "day";
  const janela = [de, agora];
  const contar = (coluna, limite = 12) => consulta(`select ${coluna} as nome, count(distinct visitante) as visitantes, count(*) as total from acessos
    where em >= $1 and em < $2 and tipo = 'pagina' group by 1 order by 2 desc, 3 desc limit ${limite}`, janela);
  const [total, anterior, serie, horas, semana, paginas, origens, aparelhos, cidades, canais, entrega, online] = await Promise.all([
    totais(...janela),
    // Sem o período anterior completo, a comparação enganaria.
    desde && desde <= antes[0] ? totais(...antes) : null,
    // A série começa quando a contagem começou: antes disso não é zero, é sem dado.
    desde ? consulta(`select to_char(p, 'YYYY-MM-DD"T"HH24:MI') as em, count(distinct a.visitante) as visitantes, count(a.id) filter (where tipo = 'pagina') as paginas, count(a.id) filter (where tipo = 'consulta') as consultas
      from generate_series(date_trunc('${passo}', greatest($1::timestamptz, $3::timestamptz) at time zone '${FUSO}'), $2::timestamptz at time zone '${FUSO}', interval '1 ${passo}') p
      left join acessos a on date_trunc('${passo}', a.em at time zone '${FUSO}') = p and a.em >= $1 and a.em < $2 group by p order by p`, [...janela, desde]) : [],
    consulta(`select extract(hour from em at time zone '${FUSO}')::int as n, count(*) as total from acessos where em >= $1 and em < $2 and tipo = 'pagina' group by 1`, janela),
    consulta(`select extract(dow from em at time zone '${FUSO}')::int as n, count(*) as total from acessos where em >= $1 and em < $2 and tipo = 'pagina' group by 1`, janela),
    contar("pagina"), contar("coalesce(origem, '')"), contar("aparelho || case when instalado then ' (aplicativo)' else '' end"),
    consulta(`with a as (select municipio, count(distinct visitante) as visitantes, count(*) filter (where tipo = 'consulta') as consultas from acessos where em >= $1 and em < $2 and municipio is not null group by 1),
        i as (select municipio, count(*) as avisos from inscricoes where confirmado and ativo group by 1)
      select municipio as nome, coalesce(visitantes, 0) as visitantes, coalesce(consultas, 0) as consultas, coalesce(avisos, 0) as avisos
      from a full join i using (municipio) order by 2 desc, 3 desc, 4 desc, 1 limit 50`, janela),
    consulta("select canal as nome, count(*) as total from inscricoes where confirmado_em >= $1 and confirmado_em < $2 group by 1 order by 2 desc", janela),
    consulta(`select i.canal, count(*) filter (where a.status in ('aceito', 'entregue')) as enviados, count(*) filter (where a.status = 'entregue') as confirmados, count(*) filter (where a.status = 'falhou') as falhas
      from avisos a join inscricoes i on i.id = a.inscricao_id where a.criado_em >= $1 and a.criado_em < $2 and a.tipo <> 'teste' group by 1 order by 1`, janela),
    uma("select count(distinct visitante) as n from acessos where em > now() - interval '5 minutes'"),
  ]);
  const preencher = (linhas, n) => Array.from({ length: n }, (_, i) => linhas.find(l => l.n === i)?.total ?? 0);
  return { dias, desde, online: online.n, total, anterior, serie, porHora: preencher(horas, 24), porSemana: preencher(semana, 7),
    paginas, origens, aparelhos, cidades, canais, entrega };
}
