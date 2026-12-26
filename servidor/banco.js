import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { registrar } from "./util.js";

const MIGRACOES = path.join(path.dirname(fileURLToPath(import.meta.url)), "../migracoes");
// bigint cabe em Number neste projeto (ids sequenciais e contagens).
pg.types.setTypeParser(pg.types.builtins.INT8, Number);

let pool;
function conexoes() {
  if (pool) return pool;
  const arquivo = process.env.BANCO_SENHA_ARQUIVO;
  pool = new pg.Pool(process.env.DATABASE_URL
    ? { connectionString: process.env.DATABASE_URL, max: 10 }
    : { host: process.env.BANCO_HOST || "banco", user: "caiuai", database: "caiuai", max: 10,
        password: arquivo && fs.readFileSync(arquivo, "utf8").trim() });
  pool.on("error", erro => registrar("erro", "banco_conexao", { erro: erro.message }));
  return pool;
}

export async function consulta(sql, valores) {
  return (await conexoes().query(sql, valores)).rows;
}
export async function uma(sql, valores) {
  return (await consulta(sql, valores))[0] ?? null;
}

/** Executa `tarefa(q)` em uma transação; `q(sql, valores)` devolve as linhas. */
export async function transacao(tarefa) {
  const cliente = await conexoes().connect();
  try {
    await cliente.query("begin");
    const r = await tarefa(async (sql, valores) => (await cliente.query(sql, valores)).rows);
    await cliente.query("commit");
    return r;
  } catch (erro) {
    await cliente.query("rollback").catch(() => {});
    throw erro;
  } finally {
    cliente.release();
  }
}

export async function fecharBanco() {
  await pool?.end();
  pool = undefined;
}

/** Cada arquivo tem a ida e, depois da linha "-- desfazer", a volta. */
function lerMigracoes() {
  return fs.readdirSync(MIGRACOES).filter(a => a.endsWith(".sql")).sort().map(nome => {
    const [ida, volta] = fs.readFileSync(path.join(MIGRACOES, nome), "utf8").split(/^-- desfazer\s*$/m);
    if (!volta) throw new Error(`${nome} não tem a seção "-- desfazer"`);
    return { nome, ida, volta };
  });
}

export async function migrar() {
  await transacao(async q => {
    await q("select pg_advisory_xact_lock(4101)");
    await q("create table if not exists migracoes (nome text primary key, em timestamptz not null default now())");
    const feitas = new Set((await q("select nome from migracoes")).map(m => m.nome));
    for (const m of lerMigracoes()) {
      if (feitas.has(m.nome)) continue;
      await q(m.ida);
      await q("insert into migracoes (nome) values ($1)", [m.nome]);
      registrar("info", "migracao_aplicada", { nome: m.nome });
    }
  });
}

/** Desfaz as últimas `quantas` migrations. Apaga os dados das tabelas que elas criaram. */
export async function desfazer(quantas) {
  await transacao(async q => {
    await q("select pg_advisory_xact_lock(4101)");
    const feitas = await q("select nome from migracoes order by nome desc limit $1", [quantas]);
    const todas = lerMigracoes();
    for (const { nome } of feitas) {
      await q(todas.find(m => m.nome === nome).volta);
      await q("delete from migracoes where nome = $1", [nome]);
      registrar("info", "migracao_desfeita", { nome });
    }
  });
}
