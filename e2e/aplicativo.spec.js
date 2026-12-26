import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "./servidor.js";

const FALTA = { id_ocorrencia: 10, municipio: "Irati", bairro: "CENTRO", latitude: -25.4672, longitude: -50.6511,
  qtd_consumidores: 1042, data_inicio: "2026-12-25 08:00:00", previsao_restabelecimento: "2026-12-25 08:30:00", status_equipe: "Em deslocamento", eh_programada: false };

async function consultarRua(page) {
  await page.goto("/");
  await page.getByRole("combobox").fill("Rua das Flores");
  await page.getByRole("option", { name: /Irati, PR/ }).click();
  await expect(page.getByRole("heading", { name: "Rua das Flores", level: 2 })).toBeVisible();
}
async function confirmarEmail(page, servidor) {
  await consultarRua(page);
  await page.getByText("Avisos por e-mail e WhatsApp").click();
  await page.getByLabel("E-mail", { exact: true }).fill("morador@example.org");
  await page.getByRole("button", { name: "Solicitar avisos" }).click();
  await expect.poll(() => servidor.envios().length).toBe(1);
  await page.goto(servidor.envios()[0].texto.match(/http\S+confirmar\?token=\w+/)[0]);
  await page.getByRole("button", { name: "Confirmar avisos" }).click();
  await expect(page.getByRole("heading", { name: "Avisos ativados" })).toBeVisible();
  await page.goto("/");
}
async function acessivel(page, nome) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map(v => `${nome}: ${v.id} ${v.nodes.map(n => `${n.target} ${n.failureSummary}`).slice(0, 4).join(" | ")}`)).toEqual([]);
}
const semSobra = async page => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

test("preferências, pausa por período e teste do canal", async ({ page, servidor }) => {
  await confirmarEmail(page, servidor);
  await page.getByRole("button", { name: "Preferências" }).click();
  const janela = page.getByRole("dialog");
  await janela.getByLabel(/Interrupção maior/).check();
  await janela.getByLabel(/Segurar os avisos/).check();
  await janela.getByLabel("Frequência máxima").selectOption("60");
  await acessivel(page, "preferências");
  await janela.getByRole("button", { name: "Salvar preferências" }).click();
  await expect(janela).toHaveCount(0);
  await expect(page.getByText("Preferências salvas.")).toBeVisible();
  const [s] = await servidor.sql("select eventos, silencio_inicio, silencio_fim, intervalo_min from inscricoes where canal = 'email'");
  expect(s).toMatchObject({ silencio_inicio: 1320, silencio_fim: 420, intervalo_min: 60 });
  expect(s.eventos).toContain("agravamento");

  await page.getByLabel(/^Pausar os avisos de/).selectOption("8");
  await expect(page.getByText(/^Pausado até/)).toBeVisible();

  await page.getByRole("button", { name: "Testar E-mail" }).click();
  await expect(page.getByText(/Teste enviado por E-mail/)).toBeVisible();
  await expect.poll(() => servidor.envios().filter(e => e.texto.includes("TESTE:")).length).toBe(1);
  // O teste também aparece no sino.
  await page.reload();
  await page.getByRole("button", { name: /Avisos recebidos, 1 não lido/ }).click();
  await expect(page.getByRole("dialog").getByText("Notificação de teste")).toBeVisible();
  await acessivel(page, "central");
  await page.getByRole("button", { name: "Marcar tudo como lido" }).click();
  await expect(page.getByRole("button", { name: "Avisos recebidos", exact: true })).toHaveCount(1);
});

test("apelido, ícone, favorito e ordem dos locais", async ({ page }) => {
  await consultarRua(page);
  await page.getByRole("button", { name: "Salvar local" }).click();
  await page.getByLabel("Rua, bairro ou cidade").first().fill("bairro Centro, Irati");
  await page.getByRole("option", { name: /Bairro · Irati, PR/ }).click();
  await expect(page.getByRole("heading", { name: "Bairro Centro" })).toBeVisible();
  await page.getByRole("button", { name: "Salvar local" }).click();
  const itens = page.locator("#notificacoes li");
  await expect(itens).toHaveCount(2);
  await itens.nth(1).getByRole("button", { name: "Editar" }).click();
  await page.getByLabel("Apelido").fill("Trabalho da Ana");
  await page.getByRole("button", { name: "Trabalho", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Salvar" }).click();
  await itens.nth(1).getByRole("button", { name: "Subir Bairro Centro" }).click();
  await expect(itens.first()).toContainText("Trabalho da Ana");
  await itens.nth(1).getByRole("button", { name: /^Favorito/ }).click();
  await expect(itens.first()).toContainText("Rua das Flores");
  await page.reload();
  await expect(itens.first()).toContainText("Rua das Flores");
  await expect(itens.nth(1)).toContainText("Trabalho da Ana");
});

test("conta leva locais e avisos para outro aparelho", async ({ page, servidor, browser }) => {
  await confirmarEmail(page, servidor);
  const entrar = async p => {
    const antes = servidor.envios().length;
    await p.getByText("Usar em outros aparelhos e meus dados").click();
    await p.getByLabel("E-mail da conta").fill("morador@example.org");
    await p.getByRole("button", { name: "Receber link" }).click();
    await expect.poll(() => servidor.envios().length).toBe(antes + 1);
    await p.goto(servidor.envios().at(-1).texto.match(/http\S+conta\/confirmar\?token=\w+/)[0]);
    await p.getByRole("button", { name: "Entrar" }).click();
    await expect(p.getByText("Conta: morador@example.org")).toBeVisible();
  };
  await entrar(page);
  await servidor.sql("update conta_links set expira = now()");
  const outro = await browser.newContext({ baseURL: servidor.url, serviceWorkers: "block" });
  const celular = await outro.newPage();
  await celular.goto("/");
  await entrar(celular);
  await expect(celular.locator("#notificacoes li").first()).toContainText("Rua das Flores");
  await expect(celular.getByRole("switch", { name: /^E-mail · Rua das Flores/ })).toBeChecked();
  await outro.close();
});

test("link da mensagem abre a consulta e não fica na barra", async ({ page }) => {
  await page.goto("/?municipio=Irati&rua=Rua+das+Flores&tipo=rua&pts=-25.4672,-50.6511");
  await expect(page.getByRole("heading", { name: "Rua das Flores", level: 2 })).toBeVisible();
  await expect.poll(() => new URL(page.url()).search).toBe("");
});

test.describe("com falta de energia", () => {
  test.use({ cenarioInicial: { copel: [FALTA] } });

  test("previsão vencida, linha do tempo, histórico e compartilhamento", async ({ page }) => {
    await consultarRua(page);
    await expect(page.getByText("Previsão ultrapassada. Aguardando atualização")).toBeVisible();
    await page.getByText("Linha do tempo").first().click();
    await expect(page.getByText(/Identificada pelo CaiuAI/)).toBeVisible();
    await page.getByText("Histórico oficial deste endereço").click();
    await expect(page.getByText(/^Acompanhado desde/)).toBeVisible();
    await expect(page.getByText("Exige um dia de leitura")).toBeVisible();
    await page.getByLabel("Serviço", { exact: true }).selectOption("agua");
    await expect(page.getByText(/Ainda não acompanhamos a água/)).toBeVisible();
    await acessivel(page, "resultado");
    await page.getByRole("button", { name: "Compartilhar" }).click();
    const imagem = page.getByRole("dialog").getByRole("img");
    await expect(imagem).toBeVisible();
    // A rua consultada pode ser a casa da pessoa.
    expect(await imagem.getAttribute("alt")).not.toContain("Flores");
    await semSobra(page);
  });

  test("painel e mapa do estado", async ({ page }, info) => {
    await page.goto("/");
    await expect(page.getByText("consumidores sem energia, em 1 interrupção de 1 município")).toBeVisible();
    await acessivel(page, "início");
    await page.getByRole("link", { name: "Abrir mapa" }).click();
    await expect(page.getByRole("heading", { name: "Mapa do Paraná" })).toBeVisible();
    await expect(page.getByRole("row", { name: /Irati 1\.042 1 0 0/ })).toBeVisible();
    await expect(page.locator("path.leaflet-interactive").first()).toBeAttached();
    await acessivel(page, "mapa");
    await page.screenshot({ path: `test-results/mapa-${info.project.name}.png`, fullPage: true });
    await page.getByLabel("Ir para o município").fill("Irati");
    await page.getByRole("button", { name: /^Energia: 1 registro/ }).click();
    await expect(page.locator(".mapa-lista").getByText("Centro, Irati")).toBeVisible();
    await semSobra(page);
  });
});

test("fonte fora do ar no painel nunca vira zero", async ({ page, servidor }) => {
  await servidor.sql("select 1");
  await page.route("**/api/painel", async r => {
    const resposta = await r.fetch();
    const d = await resposta.json();
    await r.fulfill({ json: { ...d, energia: { ...d.energia, ok: false, atual: false, atualizadoEm: null } } });
  });
  await page.goto("/");
  await expect(page.getByText("Sem dados").first()).toBeVisible();
  await expect(page.getByText("A Copel ainda não respondeu")).toBeVisible();
});

test("internet: relato por operadora e gráfico", async ({ page }) => {
  await consultarRua(page);
  await page.getByLabel("Operadora").selectOption("vivo");
  await page.getByLabel("Problema").selectOption("lenta");
  await page.getByRole("button", { name: "Relatar falha" }).click();
  await expect(page.getByText(/Vivo: internet lenta desde/)).toBeVisible();
  await page.getByRole("button", { name: "A internet já voltou" }).click();
  await expect(page.getByText(/Vivo: internet lenta desde/)).toHaveCount(0);
});

test("sem conexão mostra a última consulta com o horário", async ({ page, servidor }) => {
  await consultarRua(page);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  const link = "/?municipio=Irati&rua=Rua+das+Flores&tipo=rua&pts=-25.4672,-50.6511";
  await page.goto(link);
  await expect(page.getByText("Sem interrupção registrada")).toHaveCount(2);
  await servidor.derrubar();
  await page.goto(link);
  await expect(page.getByText(/Sem conexão\. Dados de/)).toBeVisible();
  await expect(page.getByText("Sem interrupção registrada")).toHaveCount(2);
});

test("manifesto e ícones", async ({ page, servidor }) => {
  await page.goto("/");
  const m = await (await page.request.get(servidor.url + await page.locator('link[rel="manifest"]').getAttribute("href"))).json();
  for (const i of m.icons) expect((await page.request.get(servidor.url + i.src)).status()).toBe(200);
  const sw = await (await page.request.get(servidor.url + "/sw.js")).text();
  expect(sw).not.toContain("__");
});
