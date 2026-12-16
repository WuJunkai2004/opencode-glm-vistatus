/**
 * Bar string grammar — the DOM twin of `parseBar` (`src/ui/quota-block.tsx`),
 * which also yields the used/total numbers for the compact "xx/yy" display.
 * Keep the two in step.
 *
 * Shared by the side panel and the header ring; the ring picks the worst
 * window from the same parse, so both contributions color and rank bars
 * identically.
 */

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
