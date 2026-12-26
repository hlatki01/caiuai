import { test, expect } from "./servidor.js";

const FALTA_AGUA = {
  man_protocolo: 1, man_situacao: 2, man_motivo: "ROMPIMENTO DE REDE",
  man_previsao_inicio: "26/12/2026 08:00", man_previsao_fim: "26/12/2026 18:00", man_normalizacao_previsao: "26/12/2026 22:00",
};
const FALTA_ENERGIA = {
  id_ocorrencia: 10, municipio: "Irati", bairro: "CENTRO", latitude: -25.4672, longitude: -50.6511,
  qtd_consumidores: 42, data_inicio: "2026-12-25 08:00:00", previsao_restabelecimento: null,
  status_equipe: "Em deslocamento", eh_programada: false,
};

async function consultarRua(page) {
  await page.goto("/");
  await page.getByRole("combobox").fill("Rua das Flores");
  await page.getByRole("option", { name: /Irati, PR/ }).click();
  await expect(page.getByRole("heading", { name: "Rua das Flores", level: 2 })).toBeVisible();
}

test("rua homônima: consulta a cidade escolhida", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("combobox").fill("Rua das Flores");
  await expect(page.getByRole("option", { name: /Rua · (Curitiba|Irati), PR/ })).toHaveCount(2);
  await page.getByRole("option", { name: /Irati, PR/ }).click();
  await expect(page.getByRole("button", { name: "Ver mapa de Irati" })).toBeVisible();
  await expect(page.getByText("Sem interrupção registrada")).toHaveCount(2);
});

test("busca por bairro com a cidade", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("combobox").fill("bairro Centro, Irati");
  await page.getByRole("option", { name: /Bairro · Irati, PR/ }).click();
  await expect(page.getByRole("heading", { name: "Bairro Centro" })).toBeVisible();
});

test("falta de energia sem previsão informada", async ({ page, servidor }) => {
  await servidor.cenario({ copel: [FALTA_ENERGIA] });
  await consultarRua(page);
  await expect(page.getByText("Falha de energia na sua região")).toBeVisible();
  await expect(page.getByText("Sem previsão informada", { exact: true })).toBeVisible();
  await expect(page.getByText("Sem interrupção registrada")).toHaveCount(1);
});

test.describe("fontes fora do ar", () => {
  test.use({ cenarioInicial: { copel: "fora", sanepar: "fora" } });
  test("nunca aparecem como serviço normal", async ({ page }) => {
    await consultarRua(page);
    await expect(page.getByText("Não foi possível verificar agora")).toHaveCount(2);
    await expect(page.getByText("Sem interrupção registrada")).toHaveCount(0);
  });
});

test("consulta pela localização", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: -25.4672, longitude: -50.6511 });
  await page.goto("/");
  await page.getByRole("button", { name: "Usar minha localização" }).click();
  await expect(page.getByRole("button", { name: "Ver mapa de Irati" })).toBeVisible();
});

test("salva o local, mantém após recarregar e remove", async ({ page }) => {
  await consultarRua(page);
  await page.getByRole("button", { name: "Salvar local" }).click();
  await page.reload();
  const remover = page.getByRole("button", { name: "Remover Rua das Flores, Irati" });
  await expect(remover).toBeVisible();
  page.once("dialog", d => d.accept());
  await remover.click();
  await expect(page.getByText("Local removido.")).toBeVisible();
  await expect(remover).toHaveCount(0);
});

test("avisos: confirma, recebe falta e retorno sem repetir, pausa e cancela", async ({ page, servidor }) => {
  await consultarRua(page);
  await page.getByText("Avisos por e-mail e WhatsApp").click();
  await page.getByLabel("E-mail", { exact: true }).fill("morador@example.org");
  await page.getByLabel("WhatsApp", { exact: true }).fill("42999999999");
  await page.getByRole("button", { name: "Solicitar avisos" }).click();
  await expect(page.getByText("Marque que você aceita a política")).toBeVisible();
  expect(servidor.envios()).toHaveLength(0);
  await page.getByRole("checkbox", { name: /Li e aceito/ }).first().check();
  await page.getByRole("button", { name: "Solicitar avisos" }).click();
  await expect.poll(() => servidor.envios().length).toBe(2);
  for (const envio of servidor.envios()) {
    await page.goto(envio.texto.match(/http\S+confirmar\?token=\w+/)[0]);
    await page.getByRole("button", { name: "Confirmar avisos" }).click();
    await expect(page.getByRole("heading", { name: "Avisos ativados" })).toBeVisible();
  }

  const contar = trecho => servidor.envios().filter(e => `${e.assunto} ${e.texto}`.includes(trecho)).map(e => e.canal).sort();
  // A primeira leitura só grava a referência.
  await servidor.esperarLeituras(3);
  expect(servidor.envios()).toHaveLength(2);
  await servidor.cenario({ sanepar: [FALTA_AGUA] });
  await expect.poll(() => contar("Falha no abastecimento de água"), { timeout: 12_000 }).toEqual(["email", "whatsapp"]);

  // Sanepar fora do ar não pode virar "normalizada", nem a falta pode ser avisada de novo.
  await servidor.cenario({ sanepar: "fora" }, 4);
  expect(servidor.envios()).toHaveLength(4);

  await page.goto("/");
  await page.getByRole("switch", { name: /^WhatsApp · Rua das Flores/ }).click();
  await expect(page.getByText(/Avisos desativados/)).toBeVisible();
  await servidor.cenario({}, 3);
  await expect.poll(() => contar("Situação normalizada"), { timeout: 12_000 }).toEqual(["email"]);

  const cancelar = servidor.envios().at(-1).texto.match(/http\S+cancelar\?token=\w+/)[0];
  await page.goto(cancelar);
  await page.getByRole("button", { name: "Cancelar avisos" }).click();
  await expect(page.getByRole("heading", { name: "Avisos cancelados" })).toBeVisible();
});

test("relato da comunidade abre e encerra", async ({ page }) => {
  await consultarRua(page);
  await page.getByRole("button", { name: "Estou sem luz" }).click();
  await expect(page.getByText(/Falha em andamento desde/)).toBeVisible();
  await page.getByRole("button", { name: "A luz já voltou" }).click();
  await expect(page.getByText("Você já avisou que a luz voltou aqui.")).toBeVisible();
  await expect(page.getByText(/Falha em andamento desde/)).toHaveCount(0);
});

test("mapa da cidade abre pela busca", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("combobox").fill("Irati");
  await page.getByRole("option", { name: /Mapa da cidade/ }).first().click();
  await expect(page.getByLabel("Mapa de Irati")).toBeVisible();
});

test("tema acompanha o aparelho e a página cabe na tela", async ({ page }, info) => {
  await consultarRua(page);
  const escuro = info.project.use.colorScheme === "dark";
  expect(await page.evaluate(() => document.documentElement.classList.contains("dark"))).toBe(escuro);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await info.attach("tela", { body: await page.screenshot({ path: `test-results/tela-${info.project.name}.png`, fullPage: true }), contentType: "image/png" });
});
