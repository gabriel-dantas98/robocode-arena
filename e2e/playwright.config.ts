import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  timeout: 300_000,
  expect: { timeout: 30_000 },
  retries: 0,
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: process.env.ARENA_URL || "http://127.0.0.1:7610",
    trace: "on",
    launchOptions: {
      ...(process.env.CHROMIUM_PATH && { executablePath: process.env.CHROMIUM_PATH }),
      // Para testar um endereço externo de trás de um proxy.
      ...(process.env.ARENA_PROXY && { proxy: { server: process.env.ARENA_PROXY } }),
      // WebGL por software, para rodar em máquinas sem GPU.
      args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    },
    video: "on",
    screenshot: "on",
  },
  outputDir: "./artifacts/test-results",
  reporter: [["list"], ["html", { open: "never", outputFolder: "artifacts/report" }]],
});

