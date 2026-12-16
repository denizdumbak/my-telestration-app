import { defineConfig, type Plugin } from "vite";

/** Masaüstü derlemesi: çok dosyalı (CSP 'self' ile uyumlu), yazı tipleri gömülü, Google Fonts / PWA bağlantıları yok. */
const electronHtml = (): Plugin => ({
  name: "tac-electron-html",
  transformIndexHtml: {
    order: "pre",
    handler(html) {
      return html
        .replace(/<link[^>]+(fonts\.googleapis\.com|fonts\.gstatic\.com)[^>]*>\s*/g, "")
        .replace(/<link rel="manifest"[^>]*>\s*/g, "")
        .replace("</head>", '<script type="module" src="/src/electron-fonts.ts"></script>\n</head>');
    },
  },
});
export default defineConfig({
  base: "./",
  plugins: [electronHtml()],
  build: { target: "chrome140", outDir: "dist-electron/renderer", emptyOutDir: true, assetsInlineLimit: 0, cssCodeSplit: false, modulePreload: false },
});
