// Leva os arquivos JSON da versão anterior para o banco, uma única vez. Os arquivos não são alterados.
import fs from "node:fs";
import path from "node:path";
import { transacao } from "./banco.js";
import { MUNICIPIOS } from "./enderecos.js";
import { registrar } from "./util.js";

const data = v => (v ? new Date(v) : null);

function ler(nome) {
  try {
    return JSON.parse(fs.readFileSync(path.resolve("data", nome), "utf8"));
  } catch (erro) {
    if (erro.code === "ENOENT") return null;
    throw erro;
  }
}

export async function importarJson() {
  await transacao(async q => {
    await q("select pg_advisory_xact_lock(4102)");
    if ((await q("select 1 from configuracoes where chave = 'json_importado'")).length) return;
    const inscricoes = ler("inscricoes.json") ?? [];
    const com = ler("comunidade.json") ?? {};
    const vigentes = inscricoes.filter(s => !s.expira || s.expira > Date.now());
    for (const s of vigentes) {
      const canal = s.email ? "email" : "whatsapp";
      await q(`insert into inscricoes (id, canal, destino, chave_rua, tipo_local, municipio, rua, bairro, pontos, controles, ativo, confirmado, token, codigo,
          solicitado_em, expira, confirmado_em, revisao)
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)`,
      [s.id, canal, s[canal], s.chaveRua, s.tipoLocal, s.municipio, s.rua, s.bairro ?? null, JSON.stringify(s.pontos), s.controles ?? [], !!s.ativo,
        !!s.confirmado, s.token ?? null, s.codigo ?? null, data(s.solicitadoEm), data(s.expira), s.confirmado ? data(s.solicitadoEm) : null, s.revisao ?? 0]);
    }
    for (const [chave, l] of Object.entries(com.locais ?? {})) {
      await q("insert into comunidade_locais (chave, nome, bairro, bairro_postal, lat, lon, geocodificada) values ($1, $2, $3, $4, $5, $6, $7)",
        [chave, l.nome, l.bairro ?? null, l.bairroPostal ?? null, l.ponto[0], l.ponto[1], !!l.geocodificada]);
    }
    for (const r of com.relatos ?? []) {
      const [tipo, cidade, nome] = r.local.split("|");
      const m = MUNICIPIOS.find(x => x.compacto === cidade);
      const bairro = tipo === "b" ? m?.bairros.find(b => b.bairro.replace(/[^A-Za-z0-9]/g, "").toUpperCase() === nome)?.bairro : com.locais?.[r.local]?.bairro;
      await q("insert into relatos (id, local, servico, inicio, fim, municipio, bairro) values ($1, $2, $3, $4, $5, $6, $7)",
        [r.id, r.local, r.servico, data(r.inicio), data(r.fim), m?.nome ?? null, bairro ?? null]);
      for (const voto of ["cima", "baixo"]) {
        for (const d of r.votos?.[voto] ?? []) await q("insert into relato_votos values ($1, $2, $3) on conflict do nothing", [r.id, d, voto]);
      }
      for (const d of r.voltouPor ?? []) await q("insert into relato_voltou values ($1, $2) on conflict do nothing", [r.id, d]);
    }
    for (const [chave, sintomas] of Object.entries(com.sintomas ?? {})) {
      const corte = chave.lastIndexOf("|");
      for (const [sintoma, votantes] of Object.entries(sintomas)) {
        for (const d of votantes) {
          await q("insert into sintoma_votos values ($1, $2, $3, $4, $5) on conflict do nothing",
            [chave.slice(0, corte), chave.slice(corte + 1), sintoma, d, data(com.atualizacoes?.[`${chave}|${sintoma}`])]);
        }
      }
    }
    // Confere antes de confirmar: qualquer diferença desfaz tudo e impede o servidor de subir.
    const [n] = await q("select (select count(*) from inscricoes) as i, (select count(*) from relatos) as r, (select count(*) from comunidade_locais) as l");
    const esperado = [vigentes.length, (com.relatos ?? []).length, Object.keys(com.locais ?? {}).length];
    if ([n.i, n.r, n.l].join() !== esperado.join()) throw new Error(`Importação incompleta: ${[n.i, n.r, n.l]} de ${esperado}`);
    await q("insert into configuracoes (chave, valor) values ('json_importado', $1)", [JSON.stringify({ em: new Date(), inscricoes: n.i, relatos: n.r })]);
    registrar("info", "json_importado", { inscricoes: n.i, vencidas: inscricoes.length - vigentes.length, relatos: n.r });
  });
}
