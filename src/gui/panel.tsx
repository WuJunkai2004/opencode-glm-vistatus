/** @jsxImportSource solid-js */

/**
 * The quota panel — `src/ui/panel.tsx` rendered as web DOM (Solid DOM JSX
 * instead of `@opentui/solid`).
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
 * string. `resetTime` is raw epoch ms; the line is composed here against the
 * panel's own clock. The snapshot's `title`/`value` text is printed verbatim
 * (the writer owns its language); only this panel's own copy goes through
 * `ctx.t`, so it follows the app's language. So does its wording: the reset
 * line, the label colon and the updated line read Chinese while the app's
 * interface language is Chinese (`useZh`), and English otherwise.
 */

import {
  Show,
  Index,
  createMemo,
  createSignal,
  onCleanup,
  type Accessor,
  type JSX,
} from "solid-js";
import { usePlugin, type UiSelectOption } from "@opencode/plugin/gui";
import { quotaColor, type ThemePalette } from "../ui/theme";
import { formatClockShort, formatNumber } from "../utils/format";
import {
  EXTERNAL_RECORD_POLL_MS,
  type ExternalQuotaGroup,
  type QuotaBar,
  type QuotaLabel,
} from "../utils/provider-quota";
import { parseBar } from "./bar";
import { formatClock, formatCountdown } from "./format";
import type { definition } from "./definition";
import { DARK, LIGHT } from "./palette";
import { AUTO, type QuotaReader } from "./reader";

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------

/** True while the app's interface language is Chinese — the TUI's rule
 * (`detectLangZH`): every `zh*` locale is Chinese. The panel's own wording
 * and punctuation follow it, so they never disagree with the `ctx.t` copy. */
function useZh(): Accessor<boolean> {
  const ctx = usePlugin<typeof definition>();
  return createMemo(() => ctx.locale.locale().toLowerCase().startsWith("zh"));
}

/** The reset line — `resetLineOf` (`src/ui/quota-block.tsx`) with the app's
 * wording: a countdown vs now plus the clock (weekday once the horizon
 * exceeds 12h). Reading `now()` first ties the line to the panel's clock, so
 * it re-derives on every tick; a past or absent time renders no line. */
function resetLine(
  resetTime: number | undefined,
  now: Accessor<number>,
  label: string,
  zh: boolean,
): string | null {
  if (resetTime === undefined) return null;
  now();
  const countdown = formatCountdown(resetTime, zh);
  if (countdown === "—") return null;
  const clock = formatClock(resetTime, zh);
  return zh
    ? `${label}：${countdown}${clock ? `（${clock}）` : ""}`
    : `${label}: ${countdown}${clock ? ` (${clock})` : ""}`;
}

/** Label row — `title:` ………… value, right-aligned (the wire carries the bare
 * name; the reader renders the trailing colon — full-width in Chinese). */
function LabelRow(props: { readonly group: QuotaLabel }): JSX.Element {
  const zh = useZh();
  return (
    <div class="glm-quota-card">
      <div class="glm-quota-row">
        <span class="glm-quota-key">
          {props.group.title + (zh() ? "：" : ":")}
        </span>
        <span class="glm-quota-val">{props.group.value}</span>
      </div>
    </div>
  );
}

/** Bar row: title (+ the wire value on the right), the full-width bar, the
 * reset line. The bar line carries no text, so every bar is the same length. */
function BarRow(props: {
  readonly group: QuotaBar;
  readonly now: Accessor<number>;
  readonly palette: ThemePalette;
}): JSX.Element {
  const ctx = usePlugin<typeof definition>();
  const zh = useZh();
  // Solid component bodies run once — every derived value is a memo, so a
  // new snapshot (or a theme change) updates the row without a remount.
  const parsed = createMemo(() => parseBar(props.group.bar));
  const ratio = createMemo(() => {
    const p = parsed();
    return p.form === "ratio" ? p : null;
  });
  /** Fill 0–100; an unparseable bar is empty. */
  const fill = createMemo(() => {
    const percent = parsed().percent;
    return percent === null ? 0 : Math.min(100, Math.max(0, percent));
  });
  const color = createMemo(() =>
    parsed().percent === null
      ? "var(--gq-accent)"
      : quotaColor(fill(), props.palette),
  );
  /** Right of the title: the wire value — a compact "xx/yy" for a ratio bar,
   * the percentage (or any unparseable string) verbatim otherwise. The bar
   * line itself stays text-free so all bars share one width. */
  const value = createMemo(() => {
    const r = ratio();
    return r
      ? `${formatNumber(r.used)}/${formatNumber(r.total)}`
      : props.group.bar;
  });
  const reset = createMemo(() =>
    resetLine(props.group.resetTime, props.now, ctx.t("resetsIn"), zh()),
  );

  return (
    <div class="glm-quota-card">
      <div class="glm-quota-row">
        <span class="glm-quota-key">{props.group.title}</span>
        <span class="glm-quota-amount" style={{ color: color() }}>
          {value()}
        </span>
      </div>
      <div
        class="glm-quota-track"
        role="progressbar"
        aria-label={props.group.title}
        aria-valuenow={Math.round(fill())}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          class="glm-quota-fill"
          style={{
            background: color(),
            width: `${fill()}%`,
            "--gq-fill": color(),
          }}
        />
      </div>
      <Show when={reset()}>
        <span class="glm-quota-reset">{reset()}</span>
      </Show>
    </div>
  );
}

/** One snapshot group, by its wire form. */
function QuotaRow(props: {
  readonly group: ExternalQuotaGroup;
  readonly now: Accessor<number>;
  readonly palette: ThemePalette;
}): JSX.Element {
  const isLabel = createMemo(() => "value" in props.group);
  return (
    <Show
      when={isLabel()}
      fallback={
        <BarRow
          group={props.group as QuotaBar}
          now={props.now}
          palette={props.palette}
        />
      }
    >
      <LabelRow group={props.group as QuotaLabel} />
    </Show>
  );
}

// ---------------------------------------------------------------------------
// Panel
// ---------------------------------------------------------------------------

/**
 * The panel's name — its header text and its tab title (the TUI's
 * `headerTitle`): "<label> 额度" for the source on display (the live
 * snapshot's own wire label, else the pinned entry's), else the plugin's
 * title. The tab reads it through its `title` getter, which the host tracks,
 * so the tab follows a source switch without a new tab object.
 */
export function displayTitle(
  reader: QuotaReader,
  t: (key: string) => string,
): string {
  const rec = reader.record();
  if (rec) return `${rec.label} ${t("quotaSuffix")}`;
  const pin = reader.pinned();
  const label = pin
    ? (reader.sources().find((c) => c.id === pin)?.label ?? pin)
    : undefined;
  return label ? `${label} ${t("quotaSuffix")}` : t("title");
}

export function QuotaPanel(props: {
  /** The window's shared quota reader (created once in `setup`). */
  readonly reader: QuotaReader;
}): JSX.Element {
  const ctx = usePlugin<typeof definition>();
  const ui = ctx.ui;
  const reader = props.reader;
  const zh = useZh();

  // The panel's clock: it re-derives the countdown lines between two probes.
  const [now, setNow] = createSignal(Date.now());
  const ticker = setInterval(() => setNow(Date.now()), EXTERNAL_RECORD_POLL_MS);
  onCleanup(() => clearInterval(ticker));

  const palette = createMemo(() =>
    ctx.appearance.mode() === "dark" ? DARK : LIGHT,
  );
  const tones = createMemo(() => {
    const p = palette();
    return {
      "--gq-accent": p.accent,
      "--gq-info": p.info,
      "--gq-ok": p.success,
      "--gq-warn": p.warning,
      "--gq-danger": p.error,
    } as JSX.CSSProperties;
  });

  /** Header text — see `displayTitle`. */
  const title = createMemo(() => displayTitle(reader, (key) => ctx.t(key)));
  /** Header clock — the snapshot's fetch time, worded per language:
   * "20:17 更新" in Chinese, "Updated 20:17" otherwise. */
  const updated = createMemo(() => {
    const rec = reader.record();
    if (!rec) return "";
    const time = formatClockShort(new Date(rec.ts));
    return zh()
      ? `${time} ${ctx.t("lastUpdate")}`
      : `${ctx.t("lastUpdate")} ${time}`;
  });

  /** The source switcher lists once any source answered the quota RPC. */
  const switchable = createMemo(() => reader.sources().length > 0);
  /** auto-follow → the learned sources, oldest first — the TUI's cycle order. */
  const options = createMemo<UiSelectOption[]>(() => [
    { value: AUTO, label: ctx.t("autoSource") },
    ...reader.sources().map((c) => ({ value: c.id, label: c.label })),
  ]);

  /** Why there is nothing to show. A pinned source says so instead of
   * silently falling back to GLM numbers (learned source = offline, unknown
   * id = undiscovered); unpinned, the quota RPC itself answered nothing. */
  const hint = createMemo(() => {
    if (reader.record() || !reader.settled()) return null;
    if (reader.pinned())
      return reader.pinKnown() ? ctx.t("pinOffline") : ctx.t("pinUnknown");
    return ctx.t("noSourceHint");
  });

  return (
    <div class="glm-quota" style={tones()}>
      <div class="glm-quota-header">
        <span class="glm-quota-title">{title()}</span>
        <Show when={updated()}>
          <span class="glm-quota-updated">{updated()}</span>
        </Show>
      </div>

      <Show when={switchable()}>
        <div class="glm-quota-source">
          <span class="glm-quota-source-label">{ctx.t("source")}</span>
          <ui.Select
            class="glm-quota-select"
            label={ctx.t("sourceLabel")}
            options={options()}
            value={reader.pinned() ?? AUTO}
            onChange={(value) => reader.select(value === AUTO ? null : value)}
          />
        </div>
      </Show>

      <Show
        when={reader.record()}
        fallback={
          <Show
            when={reader.settled()}
            fallback={
              <div class="glm-quota-state">
                <ui.Loader size="small" />
                <span>{ctx.t("noData")}</span>
              </div>
            }
          >
            <div class="glm-quota-state">
              <span class="glm-quota-state-icon">
                <ui.Icon name="info" size="large" />
              </span>
              <span>{ctx.t("noData")}</span>
              <Show when={hint()}>
                <span>{hint()}</span>
              </Show>
            </div>
          </Show>
        }
      >
        {(rec) => (
          <div class="glm-quota-groups">
            <Index each={rec().groups}>
              {(group) => (
                <QuotaRow group={group()} now={now} palette={palette()} />
              )}
            </Index>
          </div>
        )}
      </Show>
    </div>
  );
}
