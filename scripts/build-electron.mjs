// Masaüstü derlemesi: renderer (vite) + ana süreç ve preload (esbuild, CJS) -> dist-electron/
import { build as viteBuild } from "vite";
import { build as esbuild } from "esbuild";
import path from "node:path";
import fs from "node:fs";

const root = path.resolve(import.meta.dirname, "..");
process.chdir(root);
await viteBuild({ configFile: "vite.electron.config.ts", logLevel: "warn" });
const common = { bundle: true, platform: "node", format: "cjs", target: "node22", sourcemap: false, logLevel: "warning", external: ["electron", "electron-updater"] };
await esbuild({ ...common, entryPoints: ["electron/main.ts"], outfile: "dist-electron/main.cjs" });
await esbuild({ ...common, entryPoints: ["electron/preload.ts"], outfile: "dist-electron/preload.cjs", external: ["electron"] });
for (const f of ["sw.js", "manifest.webmanifest"]) fs.rmSync("dist-electron/renderer/" + f, { force: true });
console.log("Masaüstü derlemesi hazır: dist-electron/");
