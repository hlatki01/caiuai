import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "./servidor.js";

const falta = (id, bairro) => ({ id_ocorrencia: id, municipio: "Irati", bairro, latitude: -25.4672, longitude: -50.6511,
  qtd_consumidores: 42, data_inicio: "2026-12-25 08:00:00", previsao_restabelecimento: null, status_equipe: null, eh_programada: false });
test.use({ cenarioInicial: { copel: [falta(1, "CENTRO")] } });

test("páginas de cidade, bairro e ranking", async ({ page }, info) => {
  // Várias páginas em sequência: no WebKit, com a bateria inteira rodando, chega perto dos 30 s.
  test.slow();
  const erros = [];
  page.on("console", m => { if (m.type() === "error" && !/ERR_FAILED|Failed to load resource|tile\.openstreetmap|NetworkError|access control/i.test(m.text())) erros.push(m.text()); });
  page.on("pageerror", e => erros.push(e.message));
  for (const [rota, titulo] of [["/irati", "Energia e água em Irati"], ["/energia/irati", "Falta de energia em Irati"], ["/ranking", "Ranking de interrupções de energia"]]) {
    await page.goto(rota);
    await expect(page.getByRole("heading", { level: 1, name: titulo })).toBeVisible();
    await expect(page.getByText(/Calculando/)).toHaveCount(0);
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.map(v => `${rota}: ${v.id} ${v.nodes.slice(0, 3).map(n => `${n.target} ${n.failureSummary}`).join(" | ")}`)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/pagina${rota.replaceAll("/", "-")}-${info.project.name}.png`, fullPage: true });
  }
  await expect(page.getByText("Ainda não há leitura suficiente para comparar cidades")).toBeVisible();
  await page.goto("/irati");
  await page.locator("#bairros ~ ul").getByRole("link", { name: /^Centro/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Energia e água em Centro, Irati" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "Energia e água em Irati" })).toBeVisible();
  await page.goForward();
  await page.getByRole("button", { name: "Consultar e receber avisos" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Bairro Centro" })).toBeVisible();
  await page.goto("/cidade-que-nao-existe");
  await expect(page.getByRole("heading", { name: "Não encontramos esta página" })).toBeVisible();
  expect(erros).toEqual([]);
});

test("privacidade e termos", async ({ page }) => {
  await page.goto("/");
  for (const [nome, titulo] of [["Privacidade", "Política de privacidade"], ["Termos de uso", "Termos de uso"]]) {
    await page.getByRole("contentinfo").getByRole("link", { name: nome }).click();
    await expect(page.getByRole("heading", { level: 1, name: titulo })).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.map(v => `${nome}: ${v.id}`)).toEqual([]);
  }
});

test("administração: entra, modera e ajusta", async ({ page, servidor }) => {
  // Cinco verificações de acessibilidade seguidas levam mais de 15 s no WebKit, mesmo sem carga.
  test.slow();
  const { nome, senha } = await servidor.criarAdmin("ana", "admin");
  await Promise.all([page.waitForResponse("**/api/acesso"), page.goto("/irati/centro")]);
  await page.request.post(`${servidor.url}/api/comunidade/relato`, { data: { municipio: "Irati", nome: "Centro", tipoLocal: "bairro", servico: "agua", acao: "sem", dispositivo: "abc" } });
  await page.goto("/admin");
  await expect(page.getByLabel("Senha")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), "o login cabe na tela, sem rolagem").toBeLessThanOrEqual(0);
  await page.getByLabel("Nome").fill(nome);
  await page.getByLabel("Senha").fill("errada");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByText("Nome ou senha incorretos.")).toBeVisible();
  await page.getByLabel("Senha").fill(senha);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByText("Ocorrências abertas")).toBeVisible();
  for (const aba of ["Acessos", "Envios", "Avisos", "Operadoras", "Configurações", "Registro", "Relatos"]) {
    await page.getByRole("navigation", { name: "Seções da administração" }).getByRole("button", { name: aba }).click();
    await expect(page.getByText("Carregando…")).toHaveCount(0);
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.map(v => `${aba}: ${v.id} ${v.nodes[0].target}`)).toEqual([]);
  }
  await page.getByRole("button", { name: "Ocultar" }).click();
  await expect(page.getByRole("button", { name: "Mostrar" })).toBeVisible();
  await page.getByRole("button", { name: "Acessos" }).click();
  await page.getByRole("button", { name: "24 horas" }).click();
  await expect(page.getByRole("row", { name: "Irati 1 0 0" })).toBeVisible();
  await expect(page.locator("figcaption", { hasText: "Visitantes por hora" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.getByRole("button", { name: "Relatos", exact: true }).click();
  await expect(page.getByRole("button", { name: "Mostrar" })).toBeVisible();
  await page.getByRole("button", { name: "Sair" }).click();
  await expect(page.getByLabel("Senha")).toBeVisible();
});

test("teste de canal só aparece para o admin e vai para o contato dele", async ({ page, servidor }) => {
  test.slow();
  const grupo = page.getByRole("group", { name: "Testes do administrador" });
  await servidor.sql("insert into configuracoes (chave, valor) values ('contatos_teste', '{\"email\": \"admin@example.org\"}')");
  await page.goto("/");
  await expect(page.getByText("Salve uma rua ou bairro")).toBeVisible();
  await expect(grupo).toHaveCount(0);
  const { nome, senha } = await servidor.criarAdmin("ana", "admin");
  await page.goto("/admin");
  await page.getByLabel("Nome").fill(nome);
  await page.getByLabel("Senha").fill(senha);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByText("Ocorrências abertas")).toBeVisible();
  await page.goto("/");
  await grupo.getByRole("button", { name: "Testar E-mail" }).click();
  await expect(grupo.getByText("Teste enviado por E-mail para o seu contato de admin.")).toBeVisible();
  expect(servidor.envios().map(e => e.para)).toEqual(["admin@example.org"]);
  const { violations } = await new AxeBuilder({ page }).include("#notificacoes").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map(v => `${v.id} ${v.nodes[0].target}`)).toEqual([]);
  await grupo.scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath("teste-do-admin.png") });
  await page.goto("/admin");
  await page.getByRole("button", { name: "Sair" }).click();
  await expect(page.getByLabel("Senha")).toBeVisible();
  await page.goto("/");
  await expect(page.getByText("Salve uma rua ou bairro")).toBeVisible();
  await expect(grupo).toHaveCount(0);
});

test.describe("primeira visita", () => {
  test.use({ contagem: null });
  test("aviso de privacidade: aparece ao entrar, guarda a escolha e recusar para a contagem", async ({ page, servidor }) => {
    const aviso = page.getByRole("complementary", { name: "Privacidade e cookies" });
    const visitas = async () => (await servidor.sql("select count(*)::int as n from acessos"))[0].n;
    await Promise.all([page.waitForResponse("**/api/acesso"), page.goto("/ranking")]);
    await expect(aviso).toBeInViewport({ ratio: 0.95 });
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.map(v => `${v.id} ${v.nodes[0].target}`)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await aviso.getByRole("button", { name: "Aceitar" }).click();
    await expect(aviso).toHaveCount(0);
    await Promise.all([page.waitForResponse("**/api/acesso"), page.reload()]);
    await expect(page.getByRole("button", { name: "Cookies", exact: true })).toBeVisible();
    await expect(aviso).toHaveCount(0);
    await page.getByRole("button", { name: "Cookies", exact: true }).click();
    await aviso.getByRole("button", { name: "Recusar contagem" }).click();
    const antes = await visitas();
    await page.goto("/termos");
    await expect(page.getByRole("heading", { name: "Termos de uso", level: 1 })).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(await visitas()).toBe(antes);
    await expect(aviso).toHaveCount(0);
    await page.goto("/admin");
    await expect(page.getByLabel("Senha")).toBeVisible();
    await expect(aviso).toHaveCount(0);
  });
});
