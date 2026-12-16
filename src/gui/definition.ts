/**
 * GUI part declarations — the `./gui-experimental` window state and copy.
 *
 * The GUI part is a READER, like the TUI gate: it never fetches GLM itself,
 * it renders the snapshots the server part (`src/server.ts`) serves over the
 * host plugin-RPC channel (docs/quota-rpc.md). The TUI persists the same two
 * concepts under `glm_quota_panel.pin` / `glm_quota_panel.quotaSources`
 * (`src/utils/panel-signals.ts`, `src/ui/panel.tsx`); the window stores below
 * keep their meaning:
 *
 *   pin     — pinned quota source: null = auto-follow the selected provider,
 *             otherwise a lowercased provider id whose plugin serves the
 *             quota RPC.
 *   sources — learned quota-RPC sources: id → { label, discovery ts }. The ts
 *             only keeps the switcher order stable across restarts; entries
 *             are deduped by display label (one entry per label).
 */

import { Schema } from "effect";
import { Plugin, Store } from "@opencode/plugin/gui";
import { getTranslations, type Translations } from "../ui/i18n";

/** Copy only the GUI has: the source switcher, the launcher and the degraded hint. */
interface GuiCopy {
  readonly source: string;
  readonly sourceLabel: string;
  readonly autoSource: string;
  readonly noSourceHint: string;
  readonly open: string;
}

const ZH_GUI: GuiCopy = {
  source: "来源",
  sourceLabel: "额度数据来源",
  autoSource: "跟随当前供应商",
  noSourceHint:
    "尚未取得额度数据：请确认本插件已加入 opencode.json(c) 的 server 插件列表，且 OpenCode ≥ v2.0.25",
  open: "打开 GLM 额度面板",
};

const EN_GUI: GuiCopy = {
  source: "Source",
  sourceLabel: "Quota data source",
  autoSource: "Follow selected provider",
  noSourceHint:
    "No quota data yet: make sure this plugin is in the server plugin list of opencode.json(c) and OpenCode is v2.0.25 or newer",
  open: "Open GLM Quota panel",
};

/**
 * One locale's messages: the reader-side strings of the shared bilingual
 * table (`src/ui/i18n.ts` — the same wording the TUI panel shows) plus the
 * GUI-only copy. The snapshot's own `title`/`value` text is NOT translated
 * here: the WRITER owns its i18n (docs/quota-rpc.md).
 */
function messages(t: Translations, gui: GuiCopy) {
  return {
    title: t.title,
    quotaSuffix: t.quotaSuffix,
    resetsIn: t.resetsIn,
    noData: t.noData,
    pinOffline: t.pinOffline,
    pinUnknown: t.pinUnknown,
    lastUpdate: t.lastUpdate,
    ...gui,
  };
}

const ZH = messages(getTranslations(true), ZH_GUI);
const EN = messages(getTranslations(false), EN_GUI);

export const definition = Plugin.define({
  stores: {
    pin: Store.global(
      Schema.Struct({ provider: Schema.NullOr(Schema.String) }),
      {
        provider: null,
      },
    ),
    sources: Store.global(
      Schema.Record(
        Schema.String,
        Schema.Struct({ label: Schema.String, ts: Schema.Number }),
      ),
      {},
    ),
  },
  i18n: {
    en: EN,
    "zh-CN": ZH,
    // Chinese region variants share the zh-CN copy (the TUI treats every
    // `zh*` locale as Chinese), so a variant locale never falls back to English.
    "zh-TW": ZH,
    "zh-HK": ZH,
    zh: ZH,
  },
});
