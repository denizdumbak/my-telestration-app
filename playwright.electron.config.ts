import { defineConfig } from "@playwright/test";
// Masaüstü duman testleri: önce `npm run build:electron`. TAC_ELECTRON_EXE ile paketlenmiş uygulama (AppImage / unpacked) denenir.
export default defineConfig({ testDir: "tests/electron", timeout: 180_000, workers: 1, reporter: [["list"]] });
