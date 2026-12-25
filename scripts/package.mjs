// Derleme çıktısını yayın paketine çevirir: release/taktik_alan_cizici.html ve release/my-telestration-app.zip (kaynak dahil)
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const rel = path.join(root, "release");
const sh = (c, cwd = root) => execSync(c, { cwd, stdio: "inherit" });

sh("npx vite build");
fs.rmSync(rel, { recursive: true, force: true });
fs.mkdirSync(rel, { recursive: true });
fs.copyFileSync(path.join(root, "dist/index.html"), path.join(rel, "taktik_alan_cizici.html"));

// zip: kaynak depo düzeni + docs/ (derlenmiş PWA, GitHub Pages)
const stage = path.join(rel, "stage");
fs.mkdirSync(stage, { recursive: true });
const copy = (p) => fs.existsSync(path.join(root, p)) && fs.cpSync(path.join(root, p), path.join(stage, p), { recursive: true, filter: (s) => !/node_modules|test-results|playwright-report|[\\/]dist([\\/]|$)|[\\/]release([\\/]|$)/.test(s) });
["src", "public", "scripts", "tests", "index.html", "package.json", "package-lock.json", "tsconfig.json", "vite.config.ts", "playwright.config.ts", "README.md", ".gitignore", "electron", "build", "tools", "electron-builder.yml", "vite.electron.config.ts", "tsconfig.electron.json", "playwright.electron.config.ts", ".github"].forEach(copy);
fs.cpSync(path.join(root, "dist"), path.join(stage, "docs"), { recursive: true });
sh("zip -qr ../my-telestration-app.zip .", stage);
fs.rmSync(stage, { recursive: true, force: true });
console.log("Hazır:", fs.readdirSync(rel).join(", "));
