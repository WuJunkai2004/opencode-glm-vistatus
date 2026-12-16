/**
 * GUI quota reader — the window-side port of the TUI reader.
 *
 * The GUI part is a reader, not a fetcher: every number it shows is a
 * snapshot the server part (this plugin's `./server` export or a sibling
 * provider plugin) serves over `<providerID>.quota` / `status`. This module
 * re-creates, for the window, what the TUI does in
 * `createExternalRecordTrack` (`src/ui/panel.tsx`) and the gate's discovery
 * sweep (`src/v2/index.tsx`):
 *
 *   - target track   — probes the probe target (the pinned source, else the
 *                      selected provider's model) every 30s; a failed probe
 *                      backs that provider off for 120s — 10 min when the
 *                      channel refused the call (no quota RPC under the
 *                      id); switching targets probes at once and drops the
 *                      previous target's snapshot synchronously.
 *   - GLM track      — the TUI's direct-fetch GLM view has no window
 *                      equivalent, so the native view is the server part's
 *                      own snapshot, read through the first configured GLM
 *                      alias (`CANDIDATE_PROVIDER_IDS`). It is only polled
 *                      while the target is not already a GLM alias.
 *   - discovery      — a one-shot sweep of `provider.list()` plus passive
 *                      learning from every snapshot: whatever answers joins
 *                      the source switcher, deduped by display label.
 *
 * The probing and the snapshot validation are the TUI's own functions
 * (`src/utils/provider-quota.ts`), imported unchanged — one reader contract.
 * Anything that can fail (server unreachable, unknown rpc id, malformed
 * output) resolves to "no data"; nothing here throws past the panel.
 */

import { createKeyed, type SetupContext } from "@opencode/plugin/gui";
import { createMemo, createSignal, onCleanup, type Accessor } from "solid-js";
import { CANDIDATE_PROVIDER_IDS } from "../utils/auth";
import {
  fetchProviderQuota,
  EXTERNAL_FAILURE_BACKOFF_MS,
  EXTERNAL_RECORD_POLL_MS,
  MISSING_RPC_BACKOFF_MS,
  type ExternalQuotaRecord,
  type QuotaProbe,
  type QuotaRpcClient,
} from "../utils/provider-quota";
import type { definition } from "./definition";

type GuiContext = SetupContext<typeof definition>;

/** One learned quota source (an entry of the switcher's list). */
export interface PinCandidate {
  readonly id: string;
  /** Display label from the RPC snapshot, falling back to the raw id. */
  readonly label: string;
}

export interface QuotaReader {
  /** The snapshot on display: the target's, else the GLM fallback's. */
  readonly record: Accessor<ExternalQuotaRecord | null>;
  /**
   * True once the probes that can produce the display have all answered. While
   * false the panel shows its waiting state; with no record and `settled` it
   * shows the degraded hint.
   */
  readonly settled: Accessor<boolean>;
  /** The effective pinned source: a lowercased provider id, or null = auto-follow. */
  readonly pinned: Accessor<string | null>;
  /** True while a pinned source is one the switcher has learned. */
  readonly pinKnown: Accessor<boolean>;
  /** The learned sources, oldest discovery first (the TUI's cycle order). */
  readonly sources: Accessor<readonly PinCandidate[]>;
  /** Pin a source (a provider id) or return to auto-follow (null). */
  select(id: string | null): void;
}

/** Option value of the switcher's auto-follow entry. */
export const AUTO = "auto follow";

/**
 * Last good snapshot per provider, kept for the window's lifetime. The host
 * may remount the panel when the routed session changes; a remount starts a
 * fresh reader, and without this cache the panel would flash its loading
 * state until the new probe answers. A cached record renders at once (its
 * `ts` keeps the header honest) while the fresh probe replaces it in the
 * background. Discovery sweeps and successful polls both fill it.
 */
const lastRecords = new Map<string, ExternalQuotaRecord>();

/**
 * Upper bound for one host RPC probe. The server part's own upstream fetch
 * times out at 10s, so 15s leaves headroom; a transport that never settles
 * must not pin the loading state (or the poll timer) forever. A timed-out
 * probe counts as a normal failure and takes the 120s backoff.
 */
const PROBE_TIMEOUT_MS = 15_000;

/** A probe that produced no data and proved nothing — a timeout or a
 * transport error, NOT the channel's definitive "no quota RPC" answer. */
const NOTHING: QuotaProbe = { record: null, missing: false };

function probeWithTimeout(
  client: GuiContext["client"],
  id: string,
): Promise<QuotaProbe> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(NOTHING), PROBE_TIMEOUT_MS);
    fetchProviderQuota(quotaClient(client), id).then(
      (probe) => {
        clearTimeout(timer);
        resolve(probe);
      },
      () => {
        clearTimeout(timer);
        resolve(NOTHING);
      },
    );
  });
}

/**
 * Same rule as the TUI's `normalizePin` (`src/utils/panel-signals.ts`):
 * null = auto-follow, anything else a lowercased provider id (≤ 48 chars, no
 * whitespace). The legacy value "glm" stays valid and is consumed as
 * auto-follow by `pinned`. Garbage → null, so a corrupted entry can never
 * wedge the switcher.
 */
function normalizePin(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim().toLowerCase();
  if (!v) return null;
  if (v === "glm") return "glm";
  return v.length <= 48 && !/\s/.test(v) ? v : null;
}

/**
 * The window client narrowed to the one call the shared reader makes
 * (`client.rpc.call` → `POST /api/rpc/<id>/status`). Read `ctx.client` where
 * you call it: it changes after the server restarts.
 */
function quotaClient(client: GuiContext["client"]): QuotaRpcClient {
  return {
    rpc: {
      call: (args) =>
        client.rpc.call({ rpcID: args.rpcID, method: args.method, input: {} }),
    },
  };
}

/**
 * Provider ids of a `provider.list()` result. The client resolves to
 * `{ location, data }`; a bare array and the `{ all }` SDK shape are tolerated
 * exactly like the TUI sweep tolerates them, nothing else.
 */
function providerIds(list: unknown): string[] {
  const shape = (list ?? {}) as { data?: unknown; all?: unknown };
  const all = Array.isArray(list)
    ? list
    : Array.isArray(shape.data)
      ? shape.data
      : Array.isArray(shape.all)
        ? shape.all
        : [];
  return all.flatMap((p) => {
    const id = (p as { id?: unknown } | null)?.id;
    return typeof id === "string" && id.trim() ? [id.trim().toLowerCase()] : [];
  });
}

export function createReader(
  ctx: GuiContext,
  input: {
    /** Runs the discovery sweep once per window (the flag lives in `setup`). */
    readonly sweep: { done: boolean };
  },
): QuotaReader {
  /** Provider id → time of its last failed probe (the per-provider backoff). */
  const failed = new Map<string, number>();

  const pin = createMemo(() => normalizePin(ctx.stores.pin.value.provider));
  /** The probe target a pin names. The legacy "glm" value (and null) follows
   * the selection instead — the same fall-through as the TUI gate. */
  const pinned = createMemo<string | null>(() => {
    const p = pin();
    return p !== null && p !== "glm" ? p : null;
  });
  /** The provider selected by the routed screen's composer. `ctx.screen.current()`
   * is reactive and follows session switches, so the reader persists at the
   * window level while the target follows the routed session. */
  const selected = () =>
    ctx.screen.current()?.composer.model()?.providerID.trim().toLowerCase() ||
    undefined;
  const target = createMemo(() => pinned() ?? selected());

  /** Merge a confirmed source into the learned map — one entry per display
   * label, so a writer answering several ids with the same snapshot (the
   * server part registers one RPC per GLM alias) collapses into one entry. */
  const learn = (provider: string, label: string) => {
    const cur = ctx.stores.sources.value;
    if (cur[provider]?.label === label) return;
    if (Object.values(cur).some((v) => v.label === label)) return;
    ctx.stores.sources.update((draft) => {
      draft[provider] = { label, ts: Date.now() };
    });
  };

  /**
   * One polled source. Each target id gets its own `createKeyed` run: it
   * probes at once, re-probes on the cadence (30s, or 120s after a failure),
   * and ends with the target — its timer is cleared and a reply still in
   * flight is discarded — so the display follows a switch without waiting for
   * the round trip and never shows the previous target's numbers.
   */
  const track = (source: Accessor<string | undefined>) => {
    const [record, setRecord] = createSignal<ExternalQuotaRecord | null>(null);
    const [settled, setSettled] = createSignal(true);
    createKeyed(
      source,
      (id) => {
        let alive = true;
        let timer: ReturnType<typeof setTimeout> | undefined;
        // A new target (or the reader's first run) starts here with the last
        // good snapshot for that id: render it immediately, then let the
        // probe replace it.
        const cached = lastRecords.get(id) ?? null;
        setRecord(cached);
        setSettled(cached !== null);
        const probe = async () => {
          const { record, missing } = await probeWithTimeout(ctx.client, id);
          if (!alive) return; // the target switched mid-flight
          setSettled(true);
          setRecord(record);
          if (record) {
            lastRecords.set(id, record);
            failed.delete(id);
            learn(record.provider, record.label); // passive learning
          } else {
            failed.set(id, Date.now());
          }
          // Three cadences: data → the normal poll; a refused call (no
          // quota RPC under this id) → the slow missing cadence; any other
          // failure → the regular backoff.
          timer = setTimeout(
            () => void probe(),
            record
              ? EXTERNAL_RECORD_POLL_MS
              : missing
                ? MISSING_RPC_BACKOFF_MS
                : EXTERNAL_FAILURE_BACKOFF_MS,
          );
        };
        // A target still in backoff waits out the remainder before its first probe.
        const wait =
          (failed.get(id) ?? 0) + EXTERNAL_FAILURE_BACKOFF_MS - Date.now();
        if (wait > 0) timer = setTimeout(() => void probe(), wait);
        else void probe();
        onCleanup(() => {
          alive = false;
          if (timer !== undefined) clearTimeout(timer);
        });
      },
      {
        otherwise: () => {
          setRecord(null);
          setSettled(true);
        },
      },
    );
    return { record, settled };
  };

  // The native GLM view rides on the first GLM alias the host lists (any
  // alias answers: the server part registers the same handler under all of
  // them). It stays quiet while the target already is a GLM alias, already
  // has a snapshot of its own, or while no session screen is routed (window
  // boot / Home): a live external record suppresses the fallback probe (the
  // TUI's direct-fetch discipline), and probing before the app mounts would
  // only fail into the 120s backoff.
  const [glmProvider, setGlmProvider] = createSignal<string>(
    CANDIDATE_PROVIDER_IDS[0],
  );
  const isGlm = (id: string | undefined) =>
    id !== undefined &&
    (CANDIDATE_PROVIDER_IDS as readonly string[]).includes(id);
  const targetTrack = track(target);
  const glmTrack = track(
    createMemo(() =>
      pinned() ||
      isGlm(target()) ||
      targetTrack.record() !== null ||
      ctx.screen.current() === undefined
        ? undefined
        : glmProvider(),
    ),
  );

  const record = createMemo(() => targetTrack.record() ?? glmTrack.record());
  const settled = createMemo(() => targetTrack.settled() && glmTrack.settled());

  const sources = createMemo<PinCandidate[]>(() => {
    const learned = Object.entries(ctx.stores.sources.value)
      .sort((a, b) => a[1].ts - b[1].ts)
      .map(([id, v]) => ({ id, label: v.label || id }));
    // A pin whose source is gone still lists, by its raw id, so the switcher
    // shows what is pinned instead of silently dropping it.
    const p = pinned();
    if (p && !learned.some((c) => c.id === p))
      learned.push({ id: p, label: p });
    return learned;
  });
  const pinKnown = createMemo(() => {
    const p = pinned();
    return p === null || ctx.stores.sources.value[p] !== undefined;
  });

  /** Deferred discovery sweep: probe every host-listed provider once, so
   * sources are discoverable without being selected first. Ids already
   * learned are skipped; a provider hot-loaded later is picked up by passive
   * learning the moment its model is selected. */
  const discover = async () => {
    try {
      const list = await ctx.client.provider.list();
      const ids = providerIds(list);
      setGlmProvider(
        CANDIDATE_PROVIDER_IDS.find((c) => ids.includes(c)) ??
          CANDIDATE_PROVIDER_IDS[0],
      );
      const known = new Set(Object.keys(ctx.stores.sources.value));
      for (const id of ids) {
        if (known.has(id) || id.length > 48 || /\s/.test(id)) continue;
        void fetchProviderQuota(quotaClient(ctx.client), id).then(
          ({ record }) => {
            if (!record) return;
            lastRecords.set(id, record);
            learn(record.provider, record.label);
          },
        );
      }
    } catch {
      // no provider list → passive learning still fills the switcher
    }
  };
  /** Deferred one-shot discovery sweep: run it once a session screen exists
   * (window boot / Home has no client-backed session yet). The flag lives in
   * `setup`, so one reader per window still runs it at most once. */
  createKeyed(
    () => ctx.screen.current() !== undefined,
    (ready) => {
      if (!ready || input.sweep.done) return;
      input.sweep.done = true;
      void discover();
    },
  );

  return {
    record,
    settled,
    pinned,
    pinKnown,
    sources,
    select(id) {
      // An explicit choice probes at once, even right after a failure.
      if (id !== null) failed.delete(id);
      ctx.stores.pin.set({ provider: id });
    },
  };
}
