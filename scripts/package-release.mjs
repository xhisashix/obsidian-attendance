import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const manifest = JSON.parse(fs.readFileSync("manifest.json", "utf8"));
const pluginId = manifest.id;
const version = manifest.version;

const distDir = path.resolve("dist");
const stageDir = path.join(distDir, pluginId);
const zipName = `${pluginId}-${version}.zip`;
const zipPath = path.join(distDir, zipName);

const requiredFiles = ["manifest.json", "main.js", "styles.css"];
for (const file of requiredFiles) {
  if (!fs.existsSync(file)) {
    throw new Error(`Required build file missing: ${file}. Run "npm run build" first.`);
  }
}

fs.rmSync(stageDir, { recursive: true, force: true });
fs.rmSync(zipPath, { force: true });
fs.mkdirSync(stageDir, { recursive: true });

for (const file of requiredFiles) {
  fs.copyFileSync(file, path.join(stageDir, file));
}

execSync(`zip -r "${zipName}" "${pluginId}"`, {
  cwd: distDir,
  stdio: "inherit",
});

console.log(`Created release archive: dist/${zipName}`);
