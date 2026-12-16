import { defineConfig } from "vitest/config";
import { viteSingleFile } from "vite-plugin-singlefile";

// Build çıktısı: dist/index.html (JS + CSS içine gömülü, tek dosya) + PWA dosyaları (manifest, sw.js, icons)
export default defineConfig({
  base: "./",
  plugins: [viteSingleFile()],
  build: { target: "es2022", assetsInlineLimit: 100_000_000, cssCodeSplit: false },
  test: { include: ["src/**/*.test.ts"], environment: "node" },
});
