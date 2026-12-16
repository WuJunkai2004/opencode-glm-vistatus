// GUI part build — the `./gui-experimental` export target (dist/gui-experimental.cjs).
//
// Uses the official preset from `@opencode/plugin/gui/vite`: it compiles Solid
// JSX, writes ONE CommonJS file with every dynamic `import()` inlined (the app
// loads no second chunk) and keeps the app-provided modules external (solid-js,
// effect, @opencode/plugin/gui, @opencode/plugin/rpc, @opencode/client, Electron
// and Node built-ins). Any other effect/*, solid-js/* or @opencode/* import
// fails the build. Unlike the TUI/server bundles (build.mjs) this output is
// DOM Solid (`@jsxImportSource solid-js` per file), never `@opentui/solid`.
//
// Unminified like the other two bundles: the host records a plugin's errors
// under its name, and a readable stack is worth more than a few KB here.
import { defineConfig } from "vite";
import { gui } from "@opencode/plugin/gui/vite";

export default defineConfig({ plugins: [gui()], build: { minify: false } });
