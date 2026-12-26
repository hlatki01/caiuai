import test from "node:test";
import assert from "node:assert/strict";
import { subir } from "./apoio.js";

const CELULAR = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36";
const PC = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36";

test("acessos", async t => {
  const s = await subir("t_acessos");
  t.after(() => s.fechar());
  const { consulta } = s;
  const { aparelhoDe, numerosDeAcesso, paginaDoCaminho } = await import("../servidor/acessos.js");
  const contar = (dados, ua = PC) => s.http(`${s.base}/api/acesso`, { method: "POST", headers: { "Content-Type": "application/json", "User-Agent": ua }, body: JSON.stringify(dados) });

  await t.test("reconhece páginas e aparelhos, e recusa endereço que não existe", () => {
    assert.deepEqual(paginaDoCaminho("/"), { pagina: "inicio", municipio: null });
    assert.deepEqual(paginaDoCaminho("/energia/irati"), { pagina: "cidade", municipio: "Irati" });
    assert.deepEqual(paginaDoCaminho("/irati/centro"), { pagina: "bairro", municipio: "Irati" });
    for (const c of ["/admin", "/wp-login.php", "/nao-existe", "/irati/centro/x"]) assert.equal(paginaDoCaminho(c), null, c);
    assert.equal(aparelhoDe(CELULAR), "celular");
    assert.equal(aparelhoDe("Mozilla/5.0 (Linux; Android 14; SM-X200) Chrome/140 Safari"), "tablet");
    assert.equal(aparelhoDe(PC), "computador");
  });

  await t.test("sem visitas não há série inventada", async () => {
    const d = await numerosDeAcesso(7);
    assert.equal(d.desde, null);
    assert.deepEqual(d.serie, []);
  });

  await t.test("conta visitas sem guardar IP, rua ou bairro, e ignora robôs", async () => {
    await contar({ tipo: "pagina", caminho: "/", origem: "www.google.com" });
    await contar({ tipo: "pagina", caminho: "/irati/centro", origem: "teste.invalid" });
    await contar({ tipo: "consulta", municipio: "Irati", rua: "Rua Secreta" });
    await contar({ tipo: "pagina", caminho: "/mapa", instalado: true }, CELULAR);
    await contar({ tipo: "pagina", caminho: "/" }, "Mozilla/5.0 (compatible; Googlebot/2.1)");
    await contar({ tipo: "pagina", caminho: "/nao-existe" });
    await contar({ tipo: "consulta", municipio: "Cidade Falsa" });
    const linhas = await consulta("select * from acessos order by id");
    assert.equal(linhas.length, 4);
    assert.equal(linhas[0].origem, "google.com");
    assert.equal(linhas[1].origem, null, "o próprio site não é origem");
    assert.doesNotMatch(JSON.stringify(linhas), /127\.0\.0\.1|Secreta|centro/i);
    assert.equal(new Set(linhas.map(l => l.visitante)).size, 2);
  });

  await t.test("números do período", async () => {
    const d = await numerosDeAcesso("7");
    assert.deepEqual([d.total.visitantes, d.total.paginas, d.total.consultas, d.total.consultaram, d.online], [2, 3, 1, 1, 2]);
    assert.equal(d.anterior, null, "sem período anterior completo, não compara");
    assert.equal(d.serie.length, 1, "não mostra zero nos dias antes de a contagem existir");
    assert.equal(d.serie[0].visitantes, 2);
    assert.equal(d.porHora.reduce((a, b) => a + b), 3);
    assert.deepEqual(d.cidades, [{ nome: "Irati", visitantes: 1, consultas: 1, avisos: 0 }]);
    assert.ok(d.aparelhos.some(a => a.nome === "celular (aplicativo)"));
    assert.equal((await numerosDeAcesso("1; drop table acessos")).dias, 7);
    await consulta("insert into acessos (em, tipo, pagina, aparelho, instalado, visitante) values (now() - interval '10 days', 'pagina', 'inicio', 'celular', false, 'a'), (now() - interval '20 days', 'pagina', 'inicio', 'celular', false, 'b')");
    const depois = await numerosDeAcesso(7);
    assert.equal(depois.anterior.visitantes, 1);
    assert.equal(depois.serie.length, 7);
    assert.equal((await numerosDeAcesso(1)).serie.length, 25);
    for (const [dias, maximo] of [[90, 5], [365, 2]]) {
      const { serie, total } = await numerosDeAcesso(dias);
      assert.ok(serie.length <= maximo, `${dias} dias: ${serie.length} barras`);
      assert.equal(serie.reduce((n, b) => n + b.paginas, 0), total.paginas, "nenhuma visita fica fora das barras");
    }
  });

  await t.test("o código do visitante muda no dia seguinte e o segredo não é gravado", async t => {
    const ultimo = async () => (await consulta("select visitante from acessos order by id desc limit 1"))[0].visitante;
    await contar({ tipo: "pagina", caminho: "/" });
    const hoje = await ultimo();
    t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 86400000 });
    await contar({ tipo: "pagina", caminho: "/" });
    t.mock.timers.reset();
    assert.notEqual(await ultimo(), hoje);
    assert.equal((await consulta("select 1 from configuracoes where chave like '%visita%'")).length, 0);
  });

  await t.test("a limpeza apaga visitas depois de 12 meses", async () => {
    await consulta("insert into acessos (em, tipo, pagina, aparelho, instalado, visitante) values (now() - interval '13 months', 'pagina', 'inicio', 'celular', false, 'velho')");
    await s.app.limpar();
    assert.equal((await consulta("select 1 from acessos where visitante = 'velho'")).length, 0);
  });
});
