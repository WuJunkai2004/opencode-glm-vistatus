// Single source of truth: VERSION.txt.
// Syncs VERSION.txt → package.json "version" and src/gui/plugin.toml
// "version" (the Psychoscript manifest carries the same semver), and
// regenerates src/_version.ts. Run this before build/publish.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const versionPath = resolve(root, "VERSION.txt");
const pkgPath = resolve(root, "package.json");
const tomlPath = resolve(root, "src/gui/plugin.toml");

const version = readFileSync(versionPath, "utf-8").trim();
const m = version.match(/^(\d+)\.(\d+)\.(\d+)$/);
if (!m) {
  console.error(`[sync-version] VERSION.txt must be X.Y.Z, got: "${version}"`);
  process.exit(1);
}

const pkg = JSON.parse(readFileSync(pkgPath, "utf-8"));
if (pkg.version !== version) {
  pkg.version = version;
  writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");
  console.log(`[sync-version] package.json version → ${version}`);
} else {
  console.log(`[sync-version] package.json already at ${version}`);
}

const toml = readFileSync(tomlPath, "utf-8");
const stamped = toml.replace(/^version = ".*"$/m, `version = "${version}"`);
if (stamped !== toml) {
  writeFileSync(tomlPath, stamped);
  console.log(`[sync-version] src/gui/plugin.toml version → ${version}`);
}

writeFileSync(
  "src/_version.ts",
  `// auto-generated
export const PLUGIN_VERSION="${version}";`,
);
