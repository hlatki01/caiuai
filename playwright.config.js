import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  workers: 10,
  forbidOnly: true,
  reporter: [["list"]],
  // Sem rolagem animada: um clique durante ela erra o botão.
  use: { locale: "pt-BR", timezoneId: "America/Sao_Paulo", contextOptions: { reducedMotion: "reduce" }, trace: "retain-on-failure" },
  projects: [
    { name: "chromium", use: devices["Desktop Chrome"] },
    { name: "firefox", use: devices["Desktop Firefox"] },
    { name: "webkit", use: devices["Desktop Safari"] },
    { name: "tablet", use: devices["iPad Mini"] },
    { name: "celular-escuro", use: { ...devices["Pixel 7"], colorScheme: "dark" } },
  ],
});
