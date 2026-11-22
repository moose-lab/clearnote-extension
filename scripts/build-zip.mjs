import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(rootDir, "manifest.json"), "utf-8"));

if (manifest.description.length > 132) {
  throw new Error(`manifest description exceeds 132 chars (${manifest.description.length})`);
}

const releaseDir = path.join(rootDir, "release");
fs.mkdirSync(releaseDir, { recursive: true });

const zipName = `clearnote-extension-v${manifest.version}.zip`;
const zipPath = path.join(releaseDir, zipName);
if (fs.existsSync(zipPath)) {
  fs.unlinkSync(zipPath);
}

execFileSync(
  "zip",
  [
    "-r",
    zipPath,
    "manifest.json",
    "icons",
    "src",
    "-x",
    "*.DS_Store",
    "__MACOSX/*"
  ],
  { cwd: rootDir, stdio: "inherit" }
);

console.log(`\n✅ Chrome Web Store package ready: ${zipPath}`);
