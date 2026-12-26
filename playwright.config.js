import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  workers: 10,
  forbidOnly: true,
  reporter: [["list"]],
  use: { locale: "pt-BR", timezoneId: "America/Sao_Paulo", trace: "retain-on-failure" },
  projects: [
    { name: "chromium", use: devices["Desktop Chrome"] },
    { name: "firefox", use: devices["Desktop Firefox"] },
    { name: "webkit", use: devices["Desktop Safari"] },
    { name: "tablet", use: devices["iPad Mini"] },
    { name: "celular-escuro", use: { ...devices["Pixel 7"], colorScheme: "dark" } },
  ],
});
