/**
 * Header quota ring — the phase-2 compact indicator: a persistent
 * at-a-glance usage ring at the end of the session header row.
 *
 * GLM snapshots carry the 5h, weekly and MCP windows in that order
 * (`src/server.ts`), so the ring follows the 5h window normally and switches
 * to the weekly one only once it is full (≥ 100%). Other providers keep the
 * worst-window indicator: their window semantics are not ours to guess, so
 * the highest bar is the safe at-a-glance value.
 *
 * The ring is colored by the same green / orange / red tiers as the side
 * panel, the percentage sits beside it (compact mode drops the number), and
 * the tooltip names the window with its exact value. Clicking opens the side
 * panel — open, never a toggle: with the panel hidden-but-unclosed the host
 * still reports it in the strip, and a toggle would spend the first click
 * closing an already-hidden panel. The shell is the host's own progress
 * circle; a snapshot with only label groups, or no snapshot yet, renders
 * nothing — the panel owns the loading states.
 *
 * This is a reader, like the panel: it shares the window's single reader
 * (created once in `setup`), so the ring and the panel never run two poll
 * loops.
 */

import ui from "@opencode/ui";
import type { ExternalQuotaRecord } from "../utils/provider-quota";
import { formatPercentage } from "../utils/format";
import { clampPercent, isGlmAlias, parseBar, usageTone } from "./bar";
import type { QuotaReader } from "./reader";
import { AMOUNT_TEXT } from "./panel";

type Node = ui.Node;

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
