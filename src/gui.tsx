/** @jsxImportSource solid-js */

/**
 * GUI part entry — the `./gui-experimental` export target
 * (dist/gui-experimental.cjs, built by `vite build`).
 *
 * Loaded by OpenCode Desktop for every plugin in the server list that ships
 * this export (`opencode.json[c]`). The official web client does not load
 * config plugins' GUI parts — only built-ins — as of v2.4.6 (upstream issue
 * #60976); this `setup` needs nothing a web window lacks, so it would run
 * there unchanged once a host loads it. Third-party frontends (OpenCodeUI)
 * do not load GUI parts either. The GUI declares no id: it takes the
 * plugin's (the server part's `id`, `opencode-glm-vistatus`) and reads it as
 * `ctx.id`.
 *
 * Both a window and the desktop app's main process evaluate this file. This
 * plugin has no `main`, so nothing here may use window-only modules (Solid,
 * `createKeyed`) at module scope — they are inert placeholders in main.
 * Expensive work lives in the panel component.
 */

import { Plugin } from "@opencode/plugin/gui";
import { definition } from "./gui/definition";
import { setup } from "./gui/window";

export default Plugin.define({ ...definition, setup });
