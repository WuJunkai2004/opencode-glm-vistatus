# opencode-glm-vistatus

English | [简体中文](./README.md)

> OpenCode plugin — real-time Z.AI / ZHIPU GLM Coding Plan quota usage in the TUI sidebar and the desktop / web clients.

---

## Features

- 5-hour token quota (percentage + progress bar)
- Weekly token quota (percentage + progress bar)
- MCP tool usage (percentage + progress bar)
- Tokens used / total
- Reset countdown + local clock
- Account plan tier (Pro / Lite, etc.)
- Platform info (Z.AI / ZHIPU)
- Last refresh time + next refresh estimate
- Auto-refresh every 5 minutes (customizable, 1–1440 min); sessions share a quota record via the host KV so each refresh window triggers only one real request globally
- Bilingual: Chinese / English
- Morandi-style theme adaptation
- Progress bar color shifts with usage (green → orange → red)
- Desktop / web client quota panel (experimental): a side panel + a session-header usage ring, with multi-source switching

## Installation

### Option 1: the `opencode plugin` command (recommended, opencode 2.x)

```bash
opencode plugin add opencode-glm-vistatus
```

You can also press **`Ctrl + P`** in OpenCode, find **`plugin`** (Install Plugin), and enter the same package name. The host pulls the plugin from npm and writes the config automatically: this package carries TUI / server / GUI exports, so the host writes the server plugin list in `opencode.json` (or `opencode.jsonc`) — one entry loads all three parts (TUI sidebar, quota RPC, Desktop panel), no manual file editing.

Update / uninstall: `opencode plugin update` / `opencode plugin remove`.

### Option 2: manual configuration (fallback)

Only needed when the host has no built-in install command.

V2 (opencode 2.x) — add to `opencode.json` / `opencode.jsonc` in your config directory (the server plugin list; loads TUI / server / GUI together):

```jsonc
// opencode.json
{
  "plugins": [{ "package": "opencode-glm-vistatus" }],
}
```

Sidebar only — use the TUI config `cli.json` instead (loads the TUI only; the server / GUI parts stay dormant):

```jsonc
// cli.json
{
  "plugins": [{ "package": "opencode-glm-vistatus" }],
}
```

V1 (opencode 1.x) — add to `tui.jsonc` in your config directory:

```jsonc
{
  "$schema": "https://opencode.ai/tui.json",
  "plugin": ["opencode-glm-vistatus"],
}
```

| OS            | Config directory      |
| ------------- | --------------------- |
| Windows       | `%APPDATA%\opencode\` |
| macOS / Linux | `~/.config/opencode/` |

### Restart OpenCode

Enter any session to see the GLM quota panel in the sidebar. In the desktop / web clients, the panel lives in the session sidebar and a usage ring sits in the session header.

## Uninstallation

**1. Remove the plugin configuration**

Recommended:

```bash
opencode plugin remove opencode-glm-vistatus
```

Or delete the config manually — remove `"opencode-glm-vistatus"` from `opencode.json[c]` (V2 server plugin list, unloads all three parts), `cli.json` (V2, TUI only) and/or the `plugin` array in `tui.jsonc` (V1):

```jsonc
// opencode.json (V2 server list)
{
  "plugins": [], // remove the { "package": "opencode-glm-vistatus" } entry
}
```

```jsonc
// tui.jsonc (V1)
{
  "$schema": "https://opencode.ai/tui.json",
  "plugin": [], // remove the "opencode-glm-vistatus" entry
}
```

**2. Restart OpenCode**

## Prerequisites

1. Authenticate your Z.AI / ZHIPU account via the `/connect` command, or
2. Set the `ZAI_API_KEY` / `ZHIPU_API_KEY` environment variables

Credential discovery priority: V2 credential DB `~/.local/share/opencode/opencode.db` (honors `OPENCODE_DB` / `XDG_DATA_HOME`) → XDG `~/.local/share/opencode/auth.json` → Windows `%LOCALAPPDATA%\opencode\auth.json` → environment variables.

## Slash Commands

| Command           | Action                                                         |
| ----------------- | -------------------------------------------------------------- |
| `/glm-refresh`    | Force-refresh quota data immediately                           |
| `/glm-config`     | Plugin settings: language / border / refresh interval          |
| `/glm-mcp-manage` | Install / uninstall GLM MCP servers (alias `/glm-mcp-install`) |

Language, border and refresh-interval preferences are persisted (plugin KV) and survive restarts.

`/glm-config` opens an interactive settings menu: display language, panel border, refresh interval. The refresh interval offers presets (1 / 2 / 5 / 10 / 30 / 60 minutes) plus custom input (1–1440 minutes, invalid input rejected); changes take effect immediately with the timer rescheduled.

`/glm-mcp-manage` (alias `/glm-mcp-install`) first asks for the scope (Local project / Global user-wide), then reads that scope's config file (`opencode.json` and `opencode.jsonc` are both legal; the one holding the `mcp` field is located automatically) and renders a checkbox list of the current state: checking installs, unchecking uninstalls, and on confirm only servers whose state differs from entry are changed. Available servers:

| Server         | Type   | Description                                     |
| -------------- | ------ | ----------------------------------------------- |
| github-read    | Remote | GitHub repo knowledge & code reading            |
| glm-web-reader | Remote | Web page content extraction & structured data   |
| glm-web-search | Remote | Web search & real-time information              |
| glm-vision     | Local  | Image analysis & video understanding (GLM-4.6V) |

## Panel Layout

```
▼ GLM Quota v0.1.0         14:24
───────────────────────────────
Platform:                 ZHIPU
Plan:                       Pro
5h Token
[███████░░░░░░░░░░░░░░░░░░] 28%
Reset: 2h 30m (16:58)
Weekly quota
[██░░░░░░░░░░░░░░░░░░░░░░░░] 7%
Reset: 4d 1h (Thu 16:03)
MCP                     0/1,000
[░░░░░░░░░░░░░░░░░░░░░░░░░░] 0%
```

Progress bar color rules:

| Usage  | Color  | Meaning           |
| ------ | ------ | ----------------- |
| < 70%  | Green  | Plenty remaining  |
| 70-90% | Orange | Approaching limit |
| >= 90% | Red    | Near exhaustion   |

## Build

```bash
npm install          # install dev deps only (runtime deps are host-provided; the published package has zero deps)
npm run sync-version # generates src/_version.ts
npm run build        # typecheck + esbuild (TUI / server / GUI single file) + copy manifest
npm run typecheck    # tsc --noEmit (src/, excluding src/gui/)
npm run typecheck:gui # tsc --noEmit (src/gui/, extends @opencode/plugin/gui-experimental)
```

Build artifacts:

- `dist/tui.js` — dual-format TUI plugin bundle (`{ id, tui, setup }`); this IS the `./tui` export target: V1 hosts read the `tui` field, V2 hosts read the `setup` field
- `dist/index.js` — server plugin bundle (`{ id, setup }`); the `./server` export target: serves the GLM quota as a `<providerID>.quota` RPC for any reader (see "For plugin authors" below)
- `dist/gui.js` + `plugin.toml` — Psychoscript GUI plugin (the four `src/gui/` modules esbuild-bundled into a single `gui.js`, the manifest's `entry` points at it); strings come from the shared `src/ui/i18n.ts` table (same source as TUI / server), no locales directory needed; the `./gui-experimental` export target: the Desktop quota side panel and the session-header usage ring (requires OpenCode Desktop ≥ v2.6.0; the first run asks for the `server-rpc` capability)

## Architecture

| Aspect           | Implementation                                                     |
| ---------------- | ------------------------------------------------------------------ |
| Plugin type      | three parts: TUI sidebar + server (quota RPC) + GUI (Desktop, Psychoscript) |
| Rendering        | SolidJS (@opentui/solid)                                           |
| Data source      | Z.AI / ZHIPU Monitor API (3 endpoints per platform)                |
| Credentials      | OpenCode V2 credential DB / auth.json / environment variables      |
| HTTP client      | `fetch()` + AbortController 10s timeout                            |
| Error strategy   | `Promise.allSettled` graceful degradation (shows partial data)     |
| Refresh strategy | first fetch on mount + timed polling (default 5 min, customizable) |

## For plugin authors

This panel is **multi-provider by design**: alongside its native GLM view, any other provider plugin — AtomCode, CodeArts, or your own — can render its quota **live in the same sidebar** by registering a single `<providerID>.quota` RPC. Zero coupling, zero config, zero changes on this side.

This plugin is itself a quota source, too: `opencode plugin add` (or adding the package to the **server plugin list** — `plugins` in `opencode.json` — manually) serves the GLM quota over the same protocol (`zai-coding-plan.quota` and every other GLM provider alias) for any reader to consume. A `cli.json` TUI-only entry does not activate the server side.

See **[docs/quota-rpc.md](./docs/quota-rpc.md)** for the contract, reader behavior, and a one-file recipe for exposing your own provider's quota.

## Troubleshooting

| Symptom                     | Likely cause                                                                |
| --------------------------- | --------------------------------------------------------------------------- |
| Panel blank / no data       | Not authenticated, credential DB / auth.json not matched, or env vars unset |
| Partial data missing        | An API endpoint timed out (10s); the rest still renders                     |
| Language toggle not working | Set `GLM_VISTATUS_LANG=zh\|en` to force a language (bypasses auto-detect)   |
| Data not updating           | Restart OpenCode, or run `/glm-refresh` to refresh now                      |

## License

MIT
