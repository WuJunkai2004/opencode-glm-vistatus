/**
 * Reset-line formats for the web panel — the shared English formats
 * (`src/utils/format.ts`) plus a Chinese variant, so the line follows the
 * app's language the way the `ctx.t` copy does. The shared functions keep
 * owning the arithmetic (the rounding, the 12h weekday threshold); this
 * module only swaps the unit and weekday tokens of their output:
 *
 *   countdown  "4h 43m" / "4d 18h"  →  "4 小时 43 分" / "4 天 18 小时"
 *   clock      "Mon 14:26"          →  "周一 14:26"   (a bare "14:26" stays)
 */

import { formatResetClock, formatResetCountdown } from "../utils/format";

const WEEKDAY_ZH: Readonly<Record<string, string>> = {
  Sun: "周日",
  Mon: "周一",
  Tue: "周二",
  Wed: "周三",
  Thu: "周四",
  Fri: "周五",
  Sat: "周六",
};

/** The countdown to a reset time: "4h 43m", or "4 小时 43 分" in Chinese.
 * A past or absent time is "—" in either language. */
export function formatCountdown(resetTime: number, zh: boolean): string {
  const text = formatResetCountdown(resetTime);
  if (!zh) return text;
  return text
    .replace(/(\d+)d/g, "$1 天")
    .replace(/(\d+)h/g, "$1 小时")
    .replace(/(\d+)m/g, "$1 分");
}

/** The clock time of a reset time: "14:26", or with its weekday once the
 * horizon exceeds 12h — "Mon 14:26", or "周一 14:26" in Chinese. */
export function formatClock(resetTime: number, zh: boolean): string {
  const text = formatResetClock(resetTime);
  if (!zh || text === "") return text;
  const [day, clock] = text.split(" ");
  return clock === undefined ? text : `${WEEKDAY_ZH[day] ?? day} ${clock}`;
}
