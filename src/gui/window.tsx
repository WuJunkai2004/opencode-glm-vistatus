/** @jsxImportSource solid-js */

/**
 * Window setup — what the GUI part contributes to a Desktop window.
 * Only the window `setup` exists (no `main`): the panel uses no desktop-only
 * ability, so it is written to render the same on `"web"` and `"desktop"`
 * (today only Desktop loads config plugins' GUI parts — see `src/gui.tsx`).
 *
 *   - `Style`      — the panel/ring stylesheet, active while the plugin is.
 *   - `Panel`      — the quota panel as a side-region tab (`region: "side"`,
 *                    aligned with the TUI sidebar).
 *   - `Slot`       — the compact usage ring at the end of the session
 *                    timeline's title row (always visible, opens the panel).
 *   - `Command`    — opens the panel tab from the palette.
 *   - `MenuItem`   — the + menu entry (and launcher row) that opens the tab.
 *
 * The panel tab does NOT open by itself: it stays out of the strip until the
 * user opens it from the palette command, the session's + menu, or the header
 * ring. (The TUI sidebar always shows its panel; the desktop tab is opt-in.)
 * Afterwards it is an ordinary tab: the user selects, drags or closes it.
 *
 * The quota is account-level, so nothing here depends on the session beyond
 * opening the tab; one reader per window follows the routed session's
 * selected provider and feeds both the panel and the ring.
 */

import {
  Command,
  MenuItem,
  Panel,
  Slot,
  Style,
  type IconName,
  type MenuItem as MenuItemInput,
  type PanelTab,
  type Plugin,
} from "@opencode/plugin/gui";
import type { definition } from "./definition";
import { displayTitle, QuotaPanel } from "./panel";
import { createReader } from "./reader";
import { QuotaRing } from "./ring";
import { css } from "./style";

const TAB = "main";
const ICON: IconName = "window-analytics";

export const setup: Plugin.Setup<typeof definition> = (ctx) => {
  /** The tab's host key: `<plugin id>:main`. */
  const key = `${ctx.id}:${TAB}`;
  // The discovery sweep runs once per window, not once per panel mount.
  const sweep = { done: false };
  // One reader per window, owned by `setup` and shared by the header ring
  // and the panel: one poll loop, one place that follows the routed
  // session's selected provider. Its tracks stay idle until a screen mounts.
  const reader = createReader(ctx, { sweep });
  // The tab object is stable for the plugin's lifetime; only its title is a
  // getter, so it follows the app's language — and the source on display,
  // like the panel's header — without a new object.
  const tab: PanelTab = {
    id: TAB,
    get title() {
      return displayTitle(reader, (k) => ctx.t(k));
    },
    closable: "compact",
    fallback: true,
  };

  ctx.add(Style, css);

  ctx.add(Slot, {
    at: "session.header",
    order: 10,
    render: (input) => (
      <QuotaRing
        reader={reader}
        session={input.session}
        compact={input.compact}
        panelKey={key}
      />
    ),
  });

  ctx.add(Panel, {
    id: TAB,
    region: "side",
    width: "narrow",
    mobile: {
      get title() {
        return ctx.t("title");
      },
      order: 50,
      kind: "menu",
      icon: ICON,
    },
    list: (input) => (input.open.includes(TAB) ? [tab] : []),
    render: () => <QuotaPanel reader={reader} />,
  });

  ctx.add(Command, (): Command => {
    const session = ctx.sessions.current();
    return {
      id: "open",
      title: ctx.t("open"),
      section: "session",
      enabled: !!session,
      run: () => {
        const current = ctx.sessions.current();
        // Open, not toggle — same reason as the ring's handler: with the
        // panel hidden-but-unclosed the host still reports it visible, and
        // a toggle would close it on the first invocation.
        if (current) ctx.layout.open(key, current, { tab: "select" });
      },
    };
  });

  ctx.add(MenuItem, (): MenuItemInput => {
    const session = ctx.sessions.current();
    return {
      menu: "session.panel",
      id: "open",
      title: ctx.t("title"),
      icon: ICON,
      keybind: `${ctx.id}.open`,
      opened: !!session && ctx.layout.state(key, session) !== "closed",
      run: () => {
        if (session) ctx.layout.open(key, session, { tab: "select" });
      },
    };
  });
};
