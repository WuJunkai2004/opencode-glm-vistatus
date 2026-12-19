/**
 * Provider quota via the host plugin-RPC channel — the read side of the
 * cross-plugin protocol that lets OTHER provider plugins (atomcode,
 * codearts, …) feed this panel without any of the plugins importing each
 * other.
 *
 * Contract: a provider plugin registers `<providerID>.quota` with a
 * `status` method on the host's plugin-RPC domain (`ctx.rpc.register`,
 * server side, ≥ v2.0.25). This TUI plugin calls it through the host
 * client (`client.rpc.call` → `POST /api/rpc/<id>/status`) and expects
 *
 *   { label: string, groups: [{ title, bar, resetTime? } | { title, value }] }
 *
 * where `bar` is the QuotaBar string contract ("nn%" or "xx/yy"),
 * `title`/`value` are display-ready (the WRITER owns i18n) and
 * `resetTime` is raw `Time` — Unix epoch milliseconds — that the READER
 * renders (countdown vs now + clock/day, reader's i18n). The
 * rpcID is derived from the currently selected provider id by convention,
 * so no sibling plugin id is ever hardcoded here: adding a provider =
 * it starts serving the RPC; this panel needs zero changes.
 *
 * Everything that can fail (host without the client/rpc surface, provider
 * not logged in, transport error, malformed output) leaves the probe with
 * a null record — callers render that as "no data for this provider" and
 * fall back to the GLM view; only a call the channel itself refused sets
 * `missing` (see QuotaProbe). Unlike a cached file, the data is live:
 * there is no staleness window.
 */

/** A point in time — Unix epoch milliseconds, the same unit the GLM
 * quota parser and the panel's countdown/clock formatters use. Time is
 * carried raw and rendered by the READER; the wire never carries
 * formatted display strings. */
export type Time = number;

export interface QuotaBar {
  title: string;
  /** Bar form: "nn%" or "xx/yy" — the reader derives fill/percent. */
  bar: string;
  /** When the window resets (epoch ms). The reader renders countdown +
   * clock against its own "now" — always fresh, no i18n on the wire. */
  resetTime?: Time;
}

export interface QuotaLabel {
  title: string;
  /** Label form: right-aligned key/value row (platform, plan, …). */
  value: string;
}

export type ExternalQuotaGroup = QuotaBar | QuotaLabel;

export interface ExternalQuotaRecord {
  /** Lowercased provider id this record was fetched for. */
  provider: string;
  label: string;
  /** Fetch time (epoch ms) — drives the header clock. */
  ts: number;
  groups: ExternalQuotaGroup[];
}

/** Reader cadence — quota data changes slowly; 30s keeps countdowns fresh. */
export const EXTERNAL_RECORD_POLL_MS = 30_000;

/** After a failed probe (provider offline, handler failed, …) back off
 * before retrying — avoids one failing HTTP call every tick. Successes
 * probe on the normal cadence; the definitive "no quota RPC" answer has
 * its own, slower window below. */
export const EXTERNAL_FAILURE_BACKOFF_MS = 120_000;

/** Backoff for a probe the channel refused — `rpc.unavailable` /
 * `rpc.method_not_found`: no quota RPC is registered under the id (a
 * provider without a quota plugin, or a probe that raced a server
 * restart). The answer is definitive, so retrying at the failure cadence
 * only floods the host log; the slower window still recovers on its own
 * when a quota plugin is installed later. */
export const MISSING_RPC_BACKOFF_MS = 600_000;

const MAX_LABEL = 48;
const MAX_GROUPS = 8;
const MAX_TITLE = 48;
const MAX_BAR = 64;
const MAX_VALUE = 48;

/** rpcID convention: the writer registers `<providerID>.quota`. */
export function quotaRpcId(providerID: string): string {
  return `${providerID}.quota`;
}

function validGroup(value: unknown): ExternalQuotaGroup | null {
  if (typeof value !== "object" || value === null) return null;
  const g = value as Record<string, unknown>;
  if (
    typeof g.title !== "string" ||
    !g.title.trim() ||
    g.title.length > MAX_TITLE
  )
    return null;
  // Two forms: bar (a quota window, optional reset timestamp) or label
  // (a right-aligned key/value row). A group must be exactly one — a
  // malformed group invalidates the whole snapshot (unchanged
  // strictness). An unparsable optional resetTime is dropped, as before.
  if (typeof g.bar === "string" && g.bar.trim() && g.bar.length <= MAX_BAR) {
    const group: QuotaBar = { title: g.title, bar: g.bar };
    if (
      typeof g.resetTime === "number" &&
      Number.isFinite(g.resetTime) &&
      g.resetTime > 0
    ) {
      group.resetTime = g.resetTime;
    }
    return group;
  }
  if (
    typeof g.value === "string" &&
    g.value.trim() &&
    g.value.length <= MAX_VALUE
  ) {
    return { title: g.title, value: g.value };
  }
  return null;
}

/**
 * Minimal structural type of the host client surface this plugin needs
 * (`OpenCodeClient.rpc.call`, promise flavor). Hand-written like the rest
 * of `v2/types.ts` so the package typechecks standalone; the host injects
 * the real client.
 */
export interface QuotaRpcClient {
  rpc?: {
    call?: (input: {
      readonly rpcID: string;
      readonly method: string;
      readonly input?: unknown;
    }) => Promise<{ readonly output?: unknown }>;
  };
}

/**
 * One probe's outcome. A null `record` is "no data this time"; `missing`
 * additionally says the channel refused the call itself — `rpc.unavailable`
 * / `rpc.method_not_found`, nothing registered under this id — which is
 * definitive and worth the slower retry cadence.
 */
export interface QuotaProbe {
  readonly record: ExternalQuotaRecord | null;
  readonly missing: boolean;
}

/** A probe with no data that proved nothing — a timeout, a transport
 * error, a handler failure or malformed output. NOT the definitive
 * "no quota RPC under this id" answer. */
const NO_DATA: QuotaProbe = { record: null, missing: false };

/**
 * Validate one RPC `status` answer — the read half of `fetchProviderQuota`,
 * exported so the Desktop GUI reader (which probes through a different
 * client surface) validates against the exact same rules.
 *
 * Returns null for anything that is not a well-formed, non-empty snapshot;
 * the caller renders "no data".
 */
export function validateSnapshot(
  output: unknown,
  provider: string,
): ExternalQuotaRecord | null {
  if (typeof output !== "object" || output === null) return null;
  const rec = output as Record<string, unknown>;
  if (
    typeof rec.label !== "string" ||
    !rec.label.trim() ||
    rec.label.length > MAX_LABEL
  ) {
    return null;
  }
  if (
    !Array.isArray(rec.groups) ||
    rec.groups.length === 0 ||
    rec.groups.length > MAX_GROUPS
  ) {
    return null;
  }
  const groups: ExternalQuotaGroup[] = [];
  for (const g of rec.groups) {
    const valid = validGroup(g);
    if (!valid) return null;
    groups.push(valid);
  }
  return { provider, label: rec.label, ts: Date.now(), groups };
}

/**
 * Probe the selected provider's quota RPC. The record is null for anything
 * that is not a well-formed, non-empty snapshot; `missing` marks a call
 * the channel refused (no quota RPC registered under this id).
 */
export async function fetchProviderQuota(
  client: QuotaRpcClient | undefined,
  providerID: string,
): Promise<QuotaProbe> {
  const call = client?.rpc?.call;
  const id = providerID.trim().toLowerCase();
  if (!call || !id) return NO_DATA;

  let output: unknown;
  try {
    const res = await call({
      rpcID: quotaRpcId(id),
      method: "status",
      input: {},
    });
    output = res?.output;
  } catch (error) {
    // The promise client assigns the response body onto the thrown error,
    // so the dispatcher's error type rides on `.type`: unavailable /
    // method_not_found mean nothing is registered under this id, the one
    // definitive answer. Everything else (transport error, timeout, a
    // handler that failed, an input the host rejected) is just this probe
    // failing — no data, not "no RPC".
    const type = (error as { type?: unknown } | null)?.type;
    if (type === "rpc.unavailable" || type === "rpc.method_not_found") {
      return { record: null, missing: true };
    }
    return NO_DATA;
  }

  const record = validateSnapshot(output, id);
  return record ? { record, missing: false } : NO_DATA;
}
