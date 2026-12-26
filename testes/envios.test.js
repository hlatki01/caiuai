import test from "node:test";
import assert from "node:assert/strict";
import { subir } from "./apoio.js";

test("números de envio", async t => {
  const s = await subir("t_envios");
  t.after(() => s.fechar());
  const { consulta } = s;
  const { numerosDeEnvio } = await import("../servidor/envios.js");

  await t.test("sem avisos não há série inventada", async () => {
    const d = await numerosDeEnvio(1);
    assert.equal(d.desde, null);
    assert.deepEqual([d.serie, d.canais, d.ultimos], [[], [], []]);
    assert.equal(d.total.espera_ms, null);
  });

  await t.test("conta por canal, tipo, cidade e motivo, sem testes nem lembretes repetidos", async () => {
    const inscrever = async (canal, municipio) => (await consulta(`insert into inscricoes (id, canal, destino, chave_rua, tipo_local, municipio, rua, pontos, ativo, confirmado)
      values (gen_random_uuid(), $1, 'segredo@example.org', $2, 'rua', $2, 'Rua Secreta', '[]', true, true) returning id`, [canal, municipio]))[0].id;
    const [mail, push] = [await inscrever("email", "Irati"), await inscrever("push", "Curitiba")];
    let n = 0;
    const aviso = (id, tipo, status, { espera = null, erro = null, ha = "1 minute" } = {}) => consulta(`insert into avisos (inscricao_id, chave, tipo, titulo, linhas, status, erro, criado_em, enviado_em)
      values ($1, $2, $3, 'T', '["x"]', $4, $5, now() - $6::interval, now() - $6::interval + make_interval(secs => $7))`, [id, String(n++), tipo, status, erro, ha, espera]);
    await aviso(mail, "falta_energia", "aceito", { espera: 2 });
    await aviso(mail, "normalizado", "aceito", { espera: 4 });
    await aviso(push, "falta_energia", "entregue", { espera: 6 });
    await aviso(push, "falta_energia", "falhou", { erro: "Push HTTP 500" });
    await aviso(mail, "previsao", "cancelado", { erro: "Avisos pausados" });
    await aviso(mail, "programada", "cancelado", { erro: "Já avisado" });
    await aviso(mail, "teste", "aceito", { espera: 1 });
    await aviso(mail, "falta_energia", "pendente");
    const d = await numerosDeEnvio("1");
    assert.deepEqual(d.total, { enviados: 3, falhas: 1, dispensados: 1, espera_ms: 4000 });
    assert.equal(d.anterior, null);
    assert.deepEqual(d.canais.map(c => [c.canal, c.enviados, c.confirmados, c.falhas]), [["email", 2, 0, 0], ["push", 1, 1, 1]]);
    assert.deepEqual(d.tipos, [{ nome: "falta_energia", valor: 2 }, { nome: "normalizado", valor: 1 }]);
    assert.deepEqual(d.cidades, [{ nome: "Irati", valor: 2 }, { nome: "Curitiba", valor: 1 }]);
    assert.deepEqual(d.motivos.map(m => m.nome).sort(), ["Avisos pausados", "Push HTTP 500"]);
    assert.deepEqual([d.fila.total, d.ativos.avisos, d.ativos.locais], [1, 2, 2]);
    const soma = campo => d.serie.reduce((x, b) => x + b[campo], 0);
    assert.deepEqual([soma("total"), soma("email"), soma("whatsapp"), soma("push")], [3, 2, 0, 1]);
    assert.doesNotMatch(JSON.stringify(d), /segredo|Secreta/, "sem contato nem rua");
    await aviso(mail, "falta_energia", "aceito", { espera: 2, ha: "60 days" });
    assert.equal((await numerosDeEnvio(7)).anterior.enviados, 0);
    for (const [dias, maximo] of [[7, 7], [30, 30], [90, 14]]) assert.ok((await numerosDeEnvio(dias)).serie.length <= maximo, `${dias} dias`);
    assert.equal((await numerosDeEnvio(90)).serie.reduce((x, b) => x + b.total, 0), 4);
    assert.equal((await numerosDeEnvio(365)).dias, 90, "os avisos só duram 90 dias");
  });
});
