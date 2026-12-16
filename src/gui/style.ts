/**
 * Panel stylesheet — the DOM translation of the terminal palette
 * (`src/ui/theme.ts`). Text is `currentColor`, so it follows the app's theme
 * and the user's text color; muted text is the same color at lower opacity.
 * Only the semantic tones are the panel's own: they arrive as CSS variables
 * from the panel root (light/dark set, see `panel.tsx`), and the bar fill
 * uses the same green / orange / red tiers as the TUI (`quotaColor`).
 *
 * Layout: a compact header, an optional source switcher, then one row group
 * per quota group. The rows are flat — no surfaces, no hover (nothing in
 * them is clickable) — and a hairline separates every section from the next
 * (the header included), so the panel adds no boxes inside the app's side
 * region. Every row shares one inset (`2px`), so the header, the switcher
 * and the groups align on both edges. The hairline and the bar track are
 * `color-mix` over `currentColor`, so they follow the app's light/dark theme
 * without a second palette. The fill's glow reads `--gq-fill`, which the bar
 * row sets inline to its already-computed tone.
 *
 * Names are prefixed `glm-quota-` so nothing collides with the app's classes.
 * Sizes are in `em`/`rem`, so the panel follows the font the side region
 * gives it.
 */
export const css = `
.glm-quota {
  display: flex;
  flex-direction: column;
  --gq-line: color-mix(in srgb, currentColor 12%, transparent);
  padding: 14px 16px 18px;
  font: inherit;
  color: inherit;
  min-width: 0;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, currentColor 16%, transparent) transparent;
}
/* Every section after the header — the switcher, the groups or the waiting
   state — and every group after the first starts on a hairline. The sections
   carry the room above and below the line themselves (the root has no gap). */
.glm-quota > * + *,
.glm-quota-card + .glm-quota-card {
  border-top: 1px solid var(--gq-line);
}
.glm-quota::-webkit-scrollbar {
  width: 6px;
}
.glm-quota::-webkit-scrollbar-thumb {
  border-radius: 999px;
  background: color-mix(in srgb, currentColor 16%, transparent);
}
.glm-quota-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-width: 0;
  padding: 0 2px 10px;
}
.glm-quota-title {
  font-weight: 600;
  letter-spacing: 0.02em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.glm-quota-updated {
  flex-shrink: 0;
  font-size: 0.75rem;
  opacity: 0.5;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.glm-quota-source {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-width: 0;
  padding: 10px 2px;
}
.glm-quota-source-label {
  color: var(--gq-info);
  font-size: 0.75rem;
  opacity: 0.85;
  white-space: nowrap;
}
.glm-quota-select {
  flex-shrink: 0;
  max-width: 72%;
}
.glm-quota-groups {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.glm-quota-card {
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-width: 0;
  padding: 10px 2px;
}
.glm-quota-card:last-child {
  padding-bottom: 0;
}
.glm-quota-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  min-width: 0;
}
.glm-quota-key {
  color: var(--gq-info);
  font-size: 0.75rem;
  opacity: 0.85;
  flex-shrink: 0;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.glm-quota-val {
  text-align: right;
  overflow-wrap: anywhere;
  font-size: 0.8125rem;
  font-weight: 600;
}
.glm-quota-amount {
  flex-shrink: 0;
  font-size: 0.75rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.glm-quota-track {
  width: 100%;
  height: 6px;
  border-radius: 999px;
  background: color-mix(in srgb, currentColor 10%, transparent);
  overflow: hidden;
}
.glm-quota-fill {
  height: 100%;
  border-radius: 999px;
  transition: width 0.45s cubic-bezier(0.22, 1, 0.36, 1);
  box-shadow: 0 0 8px color-mix(in srgb, var(--gq-fill, currentColor) 45%, transparent);
}
.glm-quota-reset {
  font-size: 0.75rem;
  opacity: 0.5;
  font-variant-numeric: tabular-nums;
}
.glm-ring-body {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.glm-ring-svg {
  display: block;
  flex-shrink: 0;
}
.glm-ring-fill {
  transition: stroke-dasharray 0.45s cubic-bezier(0.22, 1, 0.36, 1);
}
.glm-ring-value {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.glm-quota-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 28px 12px;
  text-align: center;
  font-size: 0.75rem;
  line-height: 1.6;
  overflow-wrap: anywhere;
  opacity: 0.6;
}
.glm-quota-state-icon {
  display: inline-flex;
  opacity: 0.7;
}
@media (prefers-reduced-motion: reduce) {
  .glm-quota-fill,
  .glm-ring-fill {
    transition: none;
  }
}
`;
