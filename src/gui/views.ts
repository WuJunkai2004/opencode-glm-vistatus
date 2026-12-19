/**
 * The quota panel and the header ring — the Psychoscript translation of the
 * legacy DOM Solid components (`src/gui/{panel,ring}.tsx`), built from
 * `ui.*` nodes.
 *
 * Same rows, same semantics:
 *
 *   - label group  { title, value }          → `title:` ………… value (right-aligned)
 *   - bar group    { title, bar, resetTime? } → title ……………… nn% / xx/yy (compact)
 *                                               [████████████████████]  (full width)
 *                                               重置：2 小时 30 分（23:43）
 *
 * `bar` is the wire string ("nn%" or "xx/yy"); the reader derives the fill,
 * the percentage and the color from it, and an unparseable string renders as
 * a neutral, empty bar — a provider can never crash the panel with an odd
 * string. `resetTime` is raw epoch ms; the line is composed against the
 * reader's clock (a 30 s tick re-derives it between probes). The snapshot's
 * `title`/`value` text is printed verbatim (the writer owns its language);
 * only this panel's own copy goes through `I18n.T`. Colors are semantic
 * tokens, so both contributions follow the app's theme — the TUI's own
 * green / orange / red tiers (`quotaColor`), never a private palette.
 *
 * Every render wraps its tree in `view.Memo`, keyed by `reader.versionKey()`
 * plus the scheme and compact flag: an unchanged frame costs no script call.
 */

import ui from "@opencode/ui";
import type {
  ExternalQuotaGroup,
  ExternalQuotaRecord,
} from "../utils/provider-quota";
import { formatClockShort, formatNumber, formatPercentage } from "../utils/format";
import {
  clampPercent,
  isGlmAlias,
  parseBar,
  resetLine,
  usageTone,
} from "./lib";
import { AUTO, type QuotaReader } from "./reader";

type Node = ui.Node;

// Shared frozen styles — decoded once, copied per node (`UiLayoutProps`).
const ROW_SPREAD = Object.freeze({ justify: "between" as const, gap: 10 });
const INSET = Object.freeze({ px: 2 });
const CARD = Object.freeze({ ...INSET, py: 10, gap: 7 });
const KEY_TEXT = Object.freeze({ size: 11, color: "status-info" as const });
const TITLE_TEXT = Object.freeze({
  weight: "semibold" as const,
  truncate: true,
});
const UPDATED_TEXT = Object.freeze({
  size: 11,
  color: "text-weaker" as const,
  tabular: true,
  noWrap: true,
});
const AMOUNT_TEXT = Object.freeze({
  size: 11,
  weight: "semibold" as const,
  tabular: true,
  noWrap: true,
});
const RESET_TEXT = Object.freeze({
  size: 11,
  color: "text-weaker" as const,
  tabular: true,
});

/** The `ui.progressBar` tone for a fill percentage (the TUI's tiers). */
function fillTone(percent: number): "success" | "warning" | "danger" {
  if (percent >= 90) return "danger";
  if (percent >= 70) return "warning";
  return "success";
}

/**
 * The panel's name — its header text and its tab title (the TUI's
 * `headerTitle`): "<label> 额度" for the source on display (the live
 * snapshot's own wire label, else the pinned entry's), else the plugin's
 * title.
 */
export function headerTitle(reader: QuotaReader): string {
  const rec = reader.record();
  if (rec) return `${rec.label} ${reader.t("quotaSuffix")}`;
  const pin = reader.pinned();
  const label = pin
    ? (reader.sources().find((c) => c.id === pin)?.label ?? pin)
    : undefined;
  return label ? `${label} ${reader.t("quotaSuffix")}` : reader.t("title");
}

/**
 * The header clock — the snapshot's fetch time, worded per language:
 * "20:17 更新" in Chinese, "Updated 20:17" otherwise.
 */
function updatedLine(reader: QuotaReader, rec: ExternalQuotaRecord): string {
  const time = formatClockShort(new Date(rec.ts));
  return reader.zh()
    ? `${time} ${reader.t("lastUpdate")}`
    : `${reader.t("lastUpdate")} ${time}`;
}

/** One wire group, by its form: a right-aligned label row or a bar card. */
function groupNode(reader: QuotaReader, group: ExternalQuotaGroup): Node {
  if ("value" in group) {
    return ui.row({ ...ROW_SPREAD, ...INSET, py: 10 }, [
      ui.text(group.title + (reader.zh() ? "：" : ":"), {
        ...KEY_TEXT,
        truncate: true,
      }),
      ui.text(group.value, { size: 12, weight: "semibold", wrap: true }),
    ]);
  }
  const parsed = parseBar(group.bar);
  const fill = parsed.percent === null ? 0 : clampPercent(parsed.percent);
  // Right of the title: a compact "xx/yy" for a ratio bar, the percentage
  // (or any unparseable string) verbatim otherwise. The bar line itself
  // stays text-free so all bars share one width.
  const value =
    parsed.form === "ratio"
      ? `${formatNumber(parsed.used)}/${formatNumber(parsed.total)}`
      : group.bar;
  const color = parsed.percent === null ? "accent" : usageTone(fill);
  const children: Node[] = [
    ui.row({ ...ROW_SPREAD, ...INSET }, [
      ui.text(group.title, { ...KEY_TEXT, truncate: true }),
      ui.text(value, { ...AMOUNT_TEXT, color }),
    ]),
    ui.progressBar({
      value: fill,
      max: 100,
      tone: parsed.percent === null ? "neutral" : fillTone(fill),
      label: group.title,
    }),
  ];
  const reset = resetLine(group.resetTime, reader.t("resetsIn"), reader.zh());
  if (reset) children.push(ui.text(reset, RESET_TEXT));
  return ui.col(CARD, children);
}

function interleave(nodes: Node[], divider: () => Node): Node[] {
  const out: Node[] = [];
  nodes.forEach((node, i) => {
    if (i > 0) out.push(divider());
    out.push(node);
  });
  return out;
}

/**
 * The panel — header, optional source switcher, then one card per quota
 * group (a hairline between sections, as the legacy stylesheet drew it).
 * The panel shows one source at a time; a pinned-but-quiet source says so
 * instead of silently falling back to GLM numbers.
 */
export function renderPanel(view: View, reader: QuotaReader): Node | null {
  reader.sync();
  reader.ensureSweep();
  return view.Memo(
    "panel",
    `${reader.versionKey()}:${view.dark ? "d" : "l"}`,
    () => panelTree(view, reader),
  );
}

function panelTree(view: View, reader: QuotaReader): Node {
  const rec = reader.record();
  const sections: Node[] = [];

  // Header: the source on display + the snapshot's fetch clock.
  const header: Node[] = [ui.text(headerTitle(reader), TITLE_TEXT)];
  if (rec) header.push(ui.text(updatedLine(reader, rec), UPDATED_TEXT));
  sections.push(ui.row({ ...ROW_SPREAD, ...INSET, pb: 10 }, header));

  // The source switcher lists once any source answered the quota RPC.
  const learned = reader.sources();
  if (learned.length > 0) {
    const options: ui.SelectOption[] = [
      { value: AUTO, label: reader.t("autoSource") },
      ...learned.map((c) => ({ value: c.id, label: c.label })),
    ];
    sections.push(
      ui.row({ ...ROW_SPREAD, ...INSET, py: 10 }, [
        ui.text(reader.t("source"), KEY_TEXT),
        ui.select({
          value: reader.pinned() ?? AUTO,
          options,
          onChange: (ev) => {
            const v = ev.value;
            reader.select(v === AUTO || v === undefined ? null : v);
          },
        }),
      ]),
    );
  }

  // Groups, or the waiting / degraded state.
  if (rec) {
    sections.push(
      ui.col(
        {},
        interleave(
          rec.groups.map((g) => groupNode(reader, g)),
          ui.divider,
        ),
      ),
    );
  } else {
    const state: Node[] = [];
    if (!reader.settled()) {
      state.push(ui.loader());
      state.push(
        ui.text(reader.t("noData"), {
          size: 12,
          color: "text-weak",
          textAlign: "center",
        }),
      );
    } else {
      state.push(
        ui.text(reader.t("noData"), {
          size: 12,
          color: "text-weak",
          textAlign: "center",
        }),
      );
      let hint: string | null = null;
      if (reader.pinned())
        hint = reader.pinKnown()
          ? reader.t("pinOffline")
          : reader.t("pinUnknown");
      else hint = reader.t("noSourceHint");
      state.push(
        ui.text(hint, { size: 11, color: "text-weaker", textAlign: "center" }),
      );
    }
    sections.push(ui.col({ align: "center", gap: 8, py: 28, px: 12 }, state));
  }

  return ui.col(
    { grow: 1, scrollY: true, px: 12, pt: 10, pb: 16 },
    interleave(sections, ui.divider),
  );
}

// ---------------------------------------------------------------------------
// Header ring
// ---------------------------------------------------------------------------

interface RingWindow {
  readonly title: string;
  readonly percent: number;
}

/**
 * The window the ring shows. For GLM: the 5h window, switching to the weekly
 * one only when it is full. Other providers: the highest bar — their window
 * semantics are not ours to guess, so the worst window is the safe
 * at-a-glance value.
 */
function pickRingWindow(rec: ExternalQuotaRecord | null): RingWindow | null {
  if (!rec) return null;
  const bars: RingWindow[] = [];
  for (const group of rec.groups) {
    if (!("bar" in group)) continue;
    const percent = parseBar(group.bar).percent;
    if (percent === null) continue;
    bars.push({ title: group.title, percent });
  }
  if (bars.length === 0) return null;
  const worst = bars.reduce((a, b) => (b.percent > a.percent ? b : a));
  if (!isGlmAlias(rec.provider)) return worst;
  // GLM order is 5h, weekly, MCP. Keep the 5h window in view until the
  // weekly fills up; then the weekly is the one worth showing.
  const five = bars[0];
  const weekly = bars[1];
  if (weekly && weekly.percent >= 100) return weekly;
  return five ?? worst;
}

/**
 * The compact at-a-glance ring at the end of the session header row: the
 * host's progress circle plus the percentage (compact mode drops the
 * number), tooltip names the window with its exact value, and a click opens
 * the panel — open, never a toggle: with the panel hidden-but-unclosed the
 * host still reports it in the strip, and a toggle would spend the first
 * click closing an already-hidden panel. A snapshot with only label groups,
 * or no snapshot yet, renders nothing — the panel owns the loading states.
 */
export function renderRing(
  view: View,
  props: SlotProps,
  reader: QuotaReader,
  open: () => void,
): Node | null {
  reader.sync();
  reader.ensureSweep();
  const key = `ring:${props.sessionId ?? ""}`;
  const ver = `${reader.versionKey()}:${view.dark ? "d" : "l"}:${props.compact ? "c" : "w"}`;
  return view.Memo(key, ver, () => {
    const rec = reader.record();
    const picked = pickRingWindow(rec);
    if (!picked) return null;
    const fill = clampPercent(picked.percent);
    const color = usageTone(fill);
    const pct = formatPercentage(fill);
    const children: Node[] = [
      // No size/strokeWidth: the host's own compact ring, themed defaults.
      ui.progressCircle({ percentage: fill, progress: color }),
    ];
    if (!props.compact) {
      children.push(ui.text(pct, { ...AMOUNT_TEXT, color }));
    }
    const detail = rec
      ? `${rec.label} · ${picked.title} ${pct}`
      : `${picked.title} ${pct}`;
    // The trigger is hand-rolled because ui.button/ui.iconButton only take
    // text/icon children — there is no host control wrapping custom nodes.
    // The numbers below are the minimal hit-target chrome for it. `help` is
    // the host's own tooltip — a plain string, one line, the same thing the
    // legacy GUI's `Tooltip value="…"` showed; a hand-built ui.tooltip node
    // wraps character-by-character at the surface's minimum width.
    return ui.row(
      {
        gap: 6,
        align: "center",
        px: 4,
        py: 2,
        radius: 6,
        hover: "surface-hover",
        help: detail,
        onPress: () => open(),
      },
      children,
    );
  });
}
