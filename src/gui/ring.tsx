/** @jsxImportSource solid-js */

/**
 * Header quota ring — the phase-2 compact indicator (todo.md): a persistent
 * at-a-glance usage ring at the end of the session timeline's title row.
 *
 * GLM snapshots carry the 5h, weekly and MCP windows in that order
 * (`src/server.ts`), so the ring follows the 5h window normally and switches
 * to the weekly one only once it is full (≥ 100%). Other providers keep the
 * worst-window indicator: their window semantics are not ours to guess, so
 * the highest bar is the safe at-a-glance value.
 *
 * The ring is colored by the same green / orange / red tiers as the side
 * panel, the percentage sits beside it, and the tooltip names the window
 * with its exact value. Clicking opens the side panel. The shell is the
 * host's `ctx.ui.Button` (ghost/small), so padding, hover, focus and
 * typography stay the app's; only the SVG arc and the inner layout are ours.
 *
 * This is a reader, like the panel: it shares the window's single reader
 * (created once in `setup`), so the ring and the panel never run two poll
 * loops. A snapshot with only label groups, or no snapshot yet, renders
 * nothing — the panel owns the loading/empty states.
 */

import { Show, createMemo, type JSX } from "solid-js";
import { usePlugin, type MountedSession } from "@opencode/plugin/gui";
import { CANDIDATE_PROVIDER_IDS } from "../utils/auth";
import { quotaColor } from "../ui/theme";
import { formatPercentage } from "../utils/format";
import { parseBar } from "./bar";
import type { definition } from "./definition";
import { DARK, LIGHT } from "./palette";
import type { QuotaReader } from "./reader";

interface RingWindow {
  readonly title: string;
  readonly percent: number;
}

export function QuotaRing(props: {
  /** The window's shared quota reader. */
  readonly reader: QuotaReader;
  /** The timeline's session; clicking the ring opens the panel there. */
  readonly session: MountedSession;
  /** The header has no room beside the title: show the ring without its number. */
  readonly compact: boolean;
  /** The side panel's host key, `<plugin id>:main`. */
  readonly panelKey: string;
}): JSX.Element {
  const ctx = usePlugin<typeof definition>();

  const palette = createMemo(() =>
    ctx.appearance.mode() === "dark" ? DARK : LIGHT,
  );

  /** The window the ring shows. For GLM: the 5h window, switching to the
   * weekly one only when it is full. Other providers: the highest bar. */
  const picked = createMemo<RingWindow | null>(() => {
    const rec = props.reader.record();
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
    if (!(CANDIDATE_PROVIDER_IDS as readonly string[]).includes(rec.provider)) {
      return worst;
    }
    // GLM order is 5h, weekly, MCP. Keep the 5h window in view until the
    // weekly fills up; then the weekly is the one worth showing.
    const five = bars[0];
    const weekly = bars[1];
    if (weekly && weekly.percent >= 100) return weekly;
    return five ?? worst;
  });

  const fill = createMemo(() => {
    const w = picked();
    return w === null ? 0 : Math.min(100, Math.max(0, w.percent));
  });
  const tone = createMemo(() => quotaColor(fill(), palette()));
  /** The snapshot's own label (the writer owns it), e.g. "GLM". */
  const sourceLabel = createMemo(
    () => props.reader.record()?.label ?? ctx.t("title"),
  );
  /** "weekly 100%" — writer-owned title plus the reader's percentage. */
  const detail = createMemo(() => {
    const w = picked();
    return w ? `${w.title} ${formatPercentage(w.percent)}` : "";
  });

  /** The ring OPENS the panel — never a blind toggle: when the panel was
   * hidden without being closed (the shell's own region collapse), the
   * host can still report the tab as "visible" (its layout keeps the
   * region marked open), and a toggle would spend the first click closing
   * an already-hidden panel — observed live as "click twice to show it".
   * `open` shows the panel from every state; closing stays on the tab's
   * own X button. */
  const openPanel = (event: MouseEvent) => {
    event.stopPropagation();
    ctx.layout.open(props.panelKey, props.session, { tab: "select" });
  };

  return (
    <Show when={picked()}>
      <ctx.ui.Tooltip value={`${sourceLabel()} · ${detail()}`}>
        <ctx.ui.Button variant="ghost" size="small" onClick={openPanel}>
          <span class="glm-ring-body">
            <svg
              class="glm-ring-svg"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <circle
                cx="12"
                cy="12"
                r="8.5"
                pathLength="100"
                fill="none"
                stroke="currentColor"
                stroke-width="2.4"
                opacity="0.16"
              />
              <circle
                class="glm-ring-fill"
                cx="12"
                cy="12"
                r="8.5"
                pathLength="100"
                fill="none"
                stroke={tone()}
                stroke-width="2.4"
                stroke-dasharray={fill() >= 100 ? "none" : `${fill()} 100`}
                stroke-linecap={fill() > 0 ? "round" : "butt"}
                transform="rotate(-90 12 12)"
              />
            </svg>
            <Show when={!props.compact}>
              <span class="glm-ring-value" style={{ color: tone() }}>
                {formatPercentage(fill())}
              </span>
            </Show>
          </span>
        </ctx.ui.Button>
      </ctx.ui.Tooltip>
    </Show>
  );
}
