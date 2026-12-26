// Números da aba Envios da administração. Os avisos são apagados depois de 90 dias.
import { FUSO, janelaDe } from "./acessos.js";
import { consulta, uma } from "./banco.js";

const ENVIADO = "a.status in ('aceito', 'entregue')";
/** Um envio conta quando saiu; uma falha ou um cancelamento, quando o aviso foi criado. "Já avisado" nunca foi mensagem. */
const DO_PERIODO = `from avisos a join inscricoes i on i.id = a.inscricao_id where a.tipo <> 'teste' and a.erro is distinct from 'Já avisado'
  and coalesce(a.enviado_em, a.criado_em) >= $1 and coalesce(a.enviado_em, a.criado_em) < $2`;

const totais = (de, ate) => uma(`select count(*) filter (where ${ENVIADO}) as enviados, count(*) filter (where a.status = 'falhou') as falhas, count(*) filter (where a.status = 'cancelado') as dispensados,
    percentile_cont(0.5) within group (order by extract(epoch from a.enviado_em - a.criado_em) * 1000) filter (where ${ENVIADO}) as espera_ms ${DO_PERIODO}`, [de, ate]);

export async function numerosDeEnvio(pedido) {
  const { dias, agora, de, antes, passo } = await janelaDe(Math.min(Number(pedido), 90));
  const { desde } = await uma("select min(criado_em) as desde from avisos where tipo <> 'teste'");
  const janela = [de, agora];
  const [total, anterior, serie, canais, tipos, cidades, motivos, ultimos, fila, ativos] = await Promise.all([
    totais(...janela),
    desde && desde <= antes[0] ? totais(...antes) : null,
    desde ? consulta(`with e as (select date_trunc('${passo}', a.enviado_em at time zone '${FUSO}') as p, i.canal ${DO_PERIODO} and ${ENVIADO})
      select to_char(g.p, 'YYYY-MM-DD"T"HH24:MI') as em, count(e.canal) as total, count(*) filter (where canal = 'email') as email, count(*) filter (where canal = 'whatsapp') as whatsapp, count(*) filter (where canal = 'push') as push
      from generate_series(date_trunc('${passo}', greatest($1::timestamptz, $3::timestamptz) at time zone '${FUSO}'), $2::timestamptz at time zone '${FUSO}', interval '1 ${passo}') g(p)
      left join e on e.p = g.p group by g.p order by g.p`, [...janela, desde]) : [],
    consulta(`select i.canal, count(*) filter (where ${ENVIADO}) as enviados, count(*) filter (where a.status = 'entregue') as confirmados, count(*) filter (where a.status = 'falhou') as falhas,
      percentile_cont(0.5) within group (order by extract(epoch from a.enviado_em - a.criado_em) * 1000) filter (where ${ENVIADO}) as espera_ms ${DO_PERIODO} group by 1 order by 1`, janela),
    consulta(`select a.tipo as nome, count(*) as valor ${DO_PERIODO} and ${ENVIADO} group by 1 order by 2 desc, 1`, janela),
    consulta(`select i.municipio as nome, count(*) as valor ${DO_PERIODO} and ${ENVIADO} group by 1 order by 2 desc, 1 limit 12`, janela),
    consulta(`select coalesce(a.erro, 'Sem motivo registrado') as nome, count(*) as valor ${DO_PERIODO} and a.status in ('falhou', 'cancelado') group by 1 order by 2 desc, 1 limit 12`, janela),
    consulta(`select a.id, a.titulo, a.status, a.enviado_em, extract(epoch from a.enviado_em - a.criado_em) * 1000 as espera_ms, i.canal, i.municipio ${DO_PERIODO} and ${ENVIADO} order by a.enviado_em desc limit 20`, janela),
    uma("select count(*) as total, count(*) filter (where proxima_em > now() and tentativas = 0) as no_horario from avisos where status in ('pendente', 'enviando')"),
    uma("select count(*) as avisos, count(distinct chave_rua) as locais from inscricoes where confirmado and ativo"),
  ]);
  return { dias, desde, total, anterior, serie, canais, tipos, cidades, motivos, ultimos: ultimos.map(u => ({ ...u, espera_ms: Number(u.espera_ms) })), fila, ativos };
}
