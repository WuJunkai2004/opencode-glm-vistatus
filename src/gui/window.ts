/**
 * Window half — what the GUI part contributes to a Desktop window.
 *
 *   - Panel    — the quota panel as a side-region tab (`pane: "side"` is the
 *                default), with a narrow-window More-drawer row.
 *   - Slot     — the compact usage ring at the end of the session header row
 *                (always visible, opens the panel).
 *   - Command  — opens the panel tab from the palette (`<id>.open`).
 *   - MenuItem — the + menu entry that opens the tab.
 *
 * The panel tab does NOT open by itself: it stays out of the strip until the
 * user opens it from the palette command, the session's + menu, or the header
 * ring. (The TUI sidebar always shows its panel; the desktop tab is opt-in.)
 * Afterwards it is an ordinary tab: the user selects, drags or closes it.
 *
 * The quota is account-level, so nothing here depends on the session beyond
 * opening the tab; one reader per window follows the routed session's
 * selected provider and feeds both the panel and the ring.
 *
 * Psychoscript: the esbuild bundle of this file IS the `entry` named in
 * plugin.toml (dist/gui.js). `plugin`, `ui` and `task` come from the host's
 * `@opencode/plugin` / `@opencode/ui` externals; the first run asks the user
 * to trust the plugin and its `server-rpc` capability.
 */

import plugin from "@opencode/plugin";
import { createReader } from "./reader";
import { displayTitle, renderPanel } from "./panel";
import { renderRing } from "./ring";

export default plugin.defineWindow((ctx) => {
  const { Layout, I18n } = ctx.services;
  const reader = createReader(ctx);
  reader.start();
  // Copy follows the app's language; the reader bumps its version so every
  // Memo frame rebuilds.
  I18n.Changed.Connect(() => reader.invalidate());

  const openPanel = (sessionId?: string) =>
    Layout.OpenPanel("main", sessionId ? { sessionId } : undefined);

  ctx.AddPanel({
    id: "main",
    title: reader.t("title"),
    fallback: true,
    // The tab title follows the source on display (the live snapshot's own
    // wire label when pinned, else the plugin's title). Cheap and
    // synchronous; the host re-reads it when a store value it read changes.
    tabTitle: () => {
      const pin = reader.pinned();
      if (!pin) return reader.t("title");
      const label = reader.sources().find((c) => c.id === pin)?.label ?? pin;
      return `${label} ${reader.t("quotaSuffix")}`;
    },
    mobile: { title: reader.t("title"), order: 50, kind: "menu" },
    render: (view) => renderPanel(view, reader),
  });

  ctx.AddSlot({
    id: "ring",
    at: "session.header",
    order: 10,
    render: (view, props) =>
      renderRing(view, props, reader, () => openPanel(props.sessionId)),
  });

  ctx.AddCommand({
    id: "open",
    title: reader.t("open"),
    section: "session",
    requiresSession: true,
    run: () => openPanel(),
  });

  ctx.AddMenuItem({
    menu: "session.panel",
    id: "open",
    title: reader.t("title"),
    keybind: `${ctx.id}.open`,
    opened: (sessionId) => Layout.PanelState("main", sessionId) !== "closed",
    run: (target) => openPanel(target),
  });
});
