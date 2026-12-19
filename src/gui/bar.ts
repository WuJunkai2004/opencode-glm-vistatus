/**
 * Bar string grammar — the DOM twin of `parseBar` (`src/ui/quota-block.tsx`),
 * which also yields the used/total numbers for the compact "xx/yy" display.
 * Keep the two in step.
 *
 * Shared by the side panel and the header ring; the ring picks the worst
 * window from the same parse, so both contributions color and rank bars
 * identically.
 *
 * Also hosts the window side's other GUI-only helpers (the pin switcher's
 * types, the usage tiers, the Desktop-side wording over the shared format
 * primitives) — pure, host-free modules only. Shared logic imports directly
 * from its true source at each use site — `src/utils/provider-quota.ts`
 * (wire contract, cadence, snapshot validation), `src/utils/provider-ids.ts`
 * (the GLM alias table), `src/utils/format.ts` (formatting primitives) —
 * never through a re-export layer. Everything here that has a TUI home
 * (quota-block.tsx, panel-signals.ts) stays because those homes are Solid
 * modules the GUI bundle must not drag in.
 */

import { CANDIDATE_PROVIDER_IDS } from "../utils/provider-ids";
import { formatResetClock, formatResetCountdown } from "../utils/format";

// ---------------------------------------------------------------------------
// Switcher types + pin helpers
// ---------------------------------------------------------------------------

/** Upper bound for one RPC probe (the server part's own fetch times out at 10 s). */
export const TIMEOUT_S = 15;

/** One learned quota source (an entry of the switcher's list). */
export interface PinCandidate {
  readonly id: string;
  /** Display label from the RPC snapshot, falling back to the raw id. */
  readonly label: string;
}

export function isGlmAlias(id: string | undefined): boolean {
  return (
    id !== undefined &&
    (CANDIDATE_PROVIDER_IDS as readonly string[]).includes(id)
  );
}

/**
 * Same rule as the TUI's `normalizePin` (`src/utils/panel-signals.ts`):
 * null = auto-follow, anything else a lowercased provider id (≤ 48 chars, no
 * whitespace). The legacy value "glm" stays valid and is consumed as
 * auto-follow by the caller. Garbage → null, so a corrupted entry can never
 * wedge the switcher.
 */
export function normalizePin(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim().toLowerCase();
  if (!v) return null;
  if (v === "glm") return "glm";
  return v.length <= 48 && !/\s/.test(v) ? v : null;
}

// ---------------------------------------------------------------------------
// Bar string grammar — the twin of `parseBar` (`src/ui/quota-block.tsx`)
// ---------------------------------------------------------------------------

/** Number with optional thousands separators and decimals: 40 / 6,173.51 */
const NUM = String.raw`\d+(?:,\d{3})*(?:\.\d+)?`;
const PCT_RE = new RegExp(`^\\s*(${NUM})\\s*%\\s*$`);
const RATIO_RE = new RegExp(
  `^\\s*(${NUM})\\s*([kKmMbB]?)\\s*/\\s*(${NUM})\\s*([kKmMbB]?)\\s*$`,
);
const SUFFIX: Record<string, number> = { "": 1, k: 1e3, m: 1e6, b: 1e9 };

function toNumber(digits: string, suffix: string): number {
  const mult = SUFFIX[suffix.toLowerCase()] ?? 1;
  return parseFloat(digits.replace(/,/g, "")) * mult;
}

export type ParsedBar =
  | { form: "pct"; percent: number }
  | { form: "ratio"; percent: number; used: number; total: number }
  | { form: "unknown"; percent: null };

export function parseBar(bar: string): ParsedBar {
  const pct = PCT_RE.exec(bar);
  if (pct)
    return { form: "pct", percent: parseFloat(pct[1].replace(/,/g, "")) };
  const ratio = RATIO_RE.exec(bar);
  if (ratio) {
    const used = toNumber(ratio[1], ratio[2]);
    const total = toNumber(ratio[3], ratio[4]);
    if (total > 0)
      return { form: "ratio", percent: (used / total) * 100, used, total };
  }
  return { form: "unknown", percent: null };
}

// ---------------------------------------------------------------------------
// Colors — `quotaColor` (`src/ui/theme.ts`) as semantic tokens, so the ring
// and the bars follow the app's theme instead of a private hex palette.
// Higher usage = redder: <70% green, 70–90% orange, ≥90% red.
// ---------------------------------------------------------------------------

export function usageTone(percent: number): SemanticToken {
  if (percent >= 90) return "status-danger";
  if (percent >= 70) return "status-warning";
  return "status-success";
}

export function clampPercent(percent: number): number {
  return Math.min(100, Math.max(0, percent));
}

// ---------------------------------------------------------------------------
// The zh variants of the reset line — Desktop-side wording over the shared
// primitives above.
// ---------------------------------------------------------------------------

const WEEKDAY_ZH: Readonly<Record<string, string>> = {
  Sun: "周日",
  Mon: "周一",
  Tue: "周二",
  Wed: "周三",
  Thu: "周四",
  Fri: "周五",
  Sat: "周六",
};

/** The countdown to a reset: "4h 43m", or "4 小时 43 分" in Chinese. */
export function formatCountdown(resetTime: number, zh: boolean): string {
  const text = formatResetCountdown(resetTime);
  if (!zh) return text;
  return text
    .replace(/(\d+)d/g, "$1 天")
    .replace(/(\d+)h/g, "$1 小时")
    .replace(/(\d+)m/g, "$1 分");
}

/** The clock time of a reset: "14:26", or "周一 14:26" in Chinese past 12h. */
export function formatClock(resetTime: number, zh: boolean): string {
  const text = formatResetClock(resetTime);
  if (!zh || text === "") return text;
  const [day, clock] = text.split(" ");
  return clock === undefined ? text : `${WEEKDAY_ZH[day] ?? day} ${clock}`;
}

/**
 * The reset line — `resetLineOf` (`src/ui/quota-block.tsx`) with the app's
 * wording: a countdown plus the clock. A past or absent time renders null.
 */
export function resetLine(
  resetTime: number | undefined,
  label: string,
  zh: boolean,
): string | null {
  if (resetTime === undefined) return null;
  const countdown = formatCountdown(resetTime, zh);
  if (countdown === "—") return null;
  const clock = formatClock(resetTime, zh);
  return zh
    ? `${label}：${countdown}${clock ? `（${clock}）` : ""}`
    : `${label}: ${countdown}${clock ? ` (${clock})` : ""}`;
}
