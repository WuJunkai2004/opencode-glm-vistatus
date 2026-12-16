import type { ThemePalette } from "../ui/theme";

/**
 * The GUI's semantic tones. The dark set mirrors the TUI's Morandi palette
 * (`FALLBACK` in `src/ui/theme.ts`); the light set darkens each tone for
 * contrast on a light background. Text never uses these directly — it
 * inherits the app's color — and bar/ring fills go through `quotaColor`, the
 * TUI's own green (<70%) / orange (70–90%) / red (≥90%) tiers.
 *
 * Shared by the side panel and the header ring so both follow one palette.
 */
export const DARK: ThemePalette = {
  primary: "#8B9DAF",
  text: "#C5C5BB",
  muted: "#7A7A72",
  accent: "#C9A0DC",
  info: "#8DA9B8",
  success: "#9CAF8B",
  warning: "#C5B88D",
  error: "#B08A8A",
  border: "#6B6B63",
};

export const LIGHT: ThemePalette = {
  primary: "#5F7388",
  text: "#3B3F45",
  muted: "#6B6F76",
  accent: "#7A4BA0",
  info: "#3D6B85",
  success: "#557A46",
  warning: "#8A6D1F",
  error: "#A8423F",
  border: "#C9CDD3",
};
