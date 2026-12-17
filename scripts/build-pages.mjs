// GitHub Pages için web/PWA derlemesi: dist/ → docs/ (Pages: Deploy from a branch → main → /docs). Actions gerekmez.
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
execSync("npx vite build", { cwd: root, stdio: "inherit" });
const docs = path.join(root, "docs");
fs.rmSync(docs, { recursive: true, force: true });
fs.cpSync(path.join(root, "dist"), docs, { recursive: true });
fs.writeFileSync(path.join(docs, ".nojekyll"), "");
console.log("docs/ hazır:", fs.readdirSync(docs).join(", "));
