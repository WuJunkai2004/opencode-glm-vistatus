/**
 * Panel stylesheet — the DOM translation of the terminal palette
 * (`src/ui/theme.ts`). Text is `currentColor`, so it follows the app's theme
 * and the user's text color; muted text is the same color at lower opacity.
 * Only the semantic tones are the panel's own: they arrive as CSS variables
 * from the panel root (light/dark set, see `panel.tsx`), and the bar fill
 * uses the same green / orange / red tiers as the TUI (`quotaColor`).
 *
 * Layout: a compact header, an optional source switcher, then one card per
 * quota group. Surfaces are `color-mix` over `currentColor`, so they follow
 * the app's light/dark theme without a second palette. The fill's glow reads
 * `--gq-fill`, which the bar row sets inline to its already-computed tone.
 *
 * Names are prefixed `glm-quota-` so nothing collides with the app's classes.
 * Sizes are in `em`, so the panel follows the font the side region gives it.
 */
export const css = `
.glm-quota {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px 16px 18px;
  font: inherit;
  color: inherit;
  min-width: 0;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, currentColor 16%, transparent) transparent;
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
  padding: 0 2px;
}
.glm-quota-heading {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}
.glm-quota-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  flex-shrink: 0;
  border-radius: 8px;
  color: var(--gq-accent);
  background: color-mix(in srgb, var(--gq-accent) 14%, transparent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--gq-accent) 22%, transparent);
}
.glm-quota-title {
  font-weight: 600;
  letter-spacing: 0.02em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.glm-quota-updated {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
  font-size: 0.6875rem;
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
  padding: 7px 10px;
  border-radius: 9px;
  background: color-mix(in srgb, currentColor 3%, transparent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, currentColor 7%, transparent);
}
.glm-quota-source-label {
  font-size: 0.75rem;
  opacity: 0.6;
  white-space: nowrap;
}
.glm-quota-select {
  flex-shrink: 0;
  max-width: 72%;
}
.glm-quota-groups {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.glm-quota-card {
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-width: 0;
  padding: 10px 12px;
  border-radius: 10px;
  background: color-mix(in srgb, currentColor 4%, transparent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, currentColor 8%, transparent);
  transition: background 0.15s ease, box-shadow 0.15s ease;
}
.glm-quota-card:hover {
  background: color-mix(in srgb, currentColor 6%, transparent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, currentColor 14%, transparent);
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
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 0.6875rem;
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
  .glm-quota-card,
  .glm-quota-fill,
  .glm-ring-fill {
    transition: none;
  }
}
`;
