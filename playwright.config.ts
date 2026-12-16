import { defineConfig } from "@playwright/test";

// Chrome yolunu TAC_CHROME ile ver (H.264 için Google Chrome önerilir); verilmezse Playwright'ın Chromium'u kullanılır.
const executablePath = process.env.TAC_CHROME || undefined;
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 120_000,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:4173",
    viewport: { width: 1400, height: 800 },
    acceptDownloads: true,
    launchOptions: { executablePath, args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"] },
  },
  webServer: { command: "npx vite preview --port 4173 --strictPort", url: "http://localhost:4173", reuseExistingServer: true, timeout: 30_000 },
});
