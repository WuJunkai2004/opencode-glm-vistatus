/**
 * GUI quota reader — the Psychoscript port of the legacy window reader
 * (`src/gui/reader.ts`), written against the contract-1.22 services instead
 * of Solid.
 *
 * The GUI part is a reader, not a fetcher: every number it shows is a
 * snapshot a server plugin serves over `<providerID>.quota` / `status`
 * (docs/quota-rpc.md). It re-creates what the TUI does in
 * `createExternalRecordTrack` and the gate's discovery sweep:
 *
 *   - target track  — probes the pinned source, else the composer's selected
 *                     provider, every 30 s; a failed probe backs that provider
 *                     off for 120 s — 10 min when the channel refused the call
 *                     (no quota RPC under the id). Switching targets probes at
 *                     once and drops the previous target's snapshot.
 *   - GLM track     — the server part's own snapshot, read through the first
 *                     configured GLM alias; polled only while the target is not
 *                     already a GLM alias, has no snapshot of its own, and a
 *                     composer is active.
 *   - discovery     — a one-shot sweep of `GET /api/provider` plus passive
 *                     learning from every snapshot: whatever answers joins the
 *                     source switcher, deduped by display label.
 *
 * Reactivity: renders are pull-based. The reader owns one `rev` counter that
 * every state change bumps, and `versionKey()` folds everything a frame draws
 * with into one string for `view.Memo`. Composer reads happen in `sync()`,
 * which render callbacks call first — reading host services inside a render
 * registers the reactive dependency, so a model switch re-renders, `sync()`
 * retargets the track and the probe fires at once.
 *
 * Anything that can fail resolves to "no data"; nothing here throws past the
 * panel.
 */

import { CANDIDATE_PROVIDER_IDS } from "../utils/provider-ids";
import {
  EXTERNAL_FAILURE_BACKOFF_MS,
  EXTERNAL_RECORD_POLL_MS,
  MISSING_RPC_BACKOFF_MS,
  quotaRpcId,
  validateSnapshot,
  type ExternalQuotaRecord,
} from "../utils/provider-quota";
import { TIMEOUT_S, isGlmAlias, normalizePin, type PinCandidate } from "./lib";
import { getTranslations, type Translations } from "../ui/i18n";

/** Option value of the switcher's auto-follow entry. */
export const AUTO = "auto follow";

export interface QuotaReader {
  /** The snapshot on display: the target's, else the GLM fallback's. */
  record(): ExternalQuotaRecord | null;
  /**
   * True once the probes that can produce the display have all answered.
   * While false the panel shows its waiting state; with no record and
   * settled, the degraded hint.
   */
  settled(): boolean;
  /** The effective pinned source: a lowercased provider id, or null = auto. */
  pinned(): string | null;
  /** True while a pinned source is one the switcher has learned. */
  pinKnown(): boolean;
  /** The learned sources, oldest discovery first (the TUI's cycle order). */
  sources(): PinCandidate[];
  /** Bumps on every state change; the base of `versionKey()`. */
  rev(): number;
  /** Everything a frame draws with, for `view.Memo` version strings. */
  versionKey(): string;
  /** Shared-table accessor (`src/ui/i18n.ts` — the same strings the TUI
   * sidebar and the server snapshot use; one table, three consumers). */
  t(key: keyof Translations): string;
  /** True while the app's interface language is Chinese (`zh*`). */
  zh(): boolean;
  /** Retargets the tracks from the current pin + composer. Call in renders. */
  sync(): void;
  /** The one-shot discovery sweep, deferred until a composer is active. */
  ensureSweep(): void;
  /** Pin a source (a provider id) or return to auto-follow (null). */
  select(id: string | null): void;
  /** Starts the clock loop and signal wiring; once, from `init.ts`. */
  start(): void;
  /** Force a redraw (wired to `I18n.Changed` in `init.ts`). */
  invalidate(): void;
}

/** A probe with no data that proved nothing — timeout or transport error. */
const NOTHING: { record: ExternalQuotaRecord | null; missing: boolean } = {
  record: null,
  missing: false,
};

/** One polled source. */
interface Track {
  id: string | undefined;
  record: ExternalQuotaRecord | null;
  settled: boolean;
  timer: TaskHandle | undefined;
  /** Incremented per retarget; a stale in-flight probe is discarded. */
  token: number;
}

function newTrack(): Track {
  return {
    id: undefined,
    record: null,
    settled: true,
    timer: undefined,
    token: 0,
  };
}

/**
 * Last good snapshot per provider, kept for the window's lifetime. The host
 * may rebuild a panel between frames; a cached record renders at once (its
 * `ts` keeps the header honest) while the fresh probe replaces it.
 * Discovery sweeps and successful polls both fill it.
 */
const lastRecords = new Map<string, ExternalQuotaRecord>();

/**
 * One host RPC probe with a hard timeout (`task.wait` never rejects).
 * The server part's own upstream fetch times out at 10 s, so 15 s leaves
 * headroom; a transport that never settles must not pin the loading state
 * (or the poll timer) forever.
 */
async function probeWithTimeout(
  fetch: (id: string) => Promise<{
    record: ExternalQuotaRecord | null;
    missing: boolean;
  }>,
  id: string,
): Promise<{ record: ExternalQuotaRecord | null; missing: boolean }> {
  try {
    return await Promise.race([
      fetch(id),
      task.wait(TIMEOUT_S).then(() => NOTHING),
    ]);
  } catch {
    return NOTHING;
  }
}

/**
 * Provider ids of a `GET /api/provider` result. A bare array and the
 * `{ all }` SDK shape are tolerated exactly like the TUI sweep, nothing else.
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

export function createReader(ctx: WindowContext): QuotaReader {
  const { Server, Store, Composer, I18n } = ctx.services;

  /** Fires (and redraws the window) on every probe answer, clock tick and
   * pin/sources change arriving through signals. */
  const changed = ctx.CreateSignal();

  /** Declared in `plugin.toml` `[[stores]]`; shared across windows. */
  const pinStore = Store.Value<{ provider: string | null }>("pin", {
    provider: null,
  });
  const sourcesStore = Store.Value<
    Record<string, { label: string; ts: number }>
  >("sources", {});

  let rev = 1;
  const bump = () => {
    rev += 1;
    changed.Fire();
  };

  /** Provider id → time of its last failed probe (the per-provider backoff). */
  const failed = new Map<string, number>();

  const pin = (): string | null => normalizePin(pinStore.Get().provider);
  /** The probe target a pin names. The legacy "glm" value (and null) follows
   * the selection instead — the same fall-through as the TUI gate. */
  const pinned = (): string | null => {
    const p = pin();
    return p !== null && p !== "glm" ? p : null;
  };

  /** The TUI's rule (`detectLangZH`): every `zh*` locale is Chinese. The
   * host's `I18n.Locale()` is the Desktop-side locale source. */
  const zh = (): boolean => {
    const info = I18n.Locale();
    return /^zh/i.test(info.tag) || /^zh/i.test(info.id);
  };

  /** The provider selected by the composer. Reading `Composer.Model()` inside
   * a render is the reactive dependency; in tasks it is a plain read. */
  const selected = (): string | undefined => {
    const model = Composer.Model();
    const id = model?.providerId;
    return typeof id === "string" && id.trim()
      ? id.trim().toLowerCase()
      : undefined;
  };

  const targetId = (): string | undefined => pinned() ?? selected();

  // The native GLM view rides on the first GLM alias the host lists (any
  // alias answers: the server part registers the same handler under all of
  // them). It stays quiet while the target already is a GLM alias, already
  // has a snapshot of its own, or while no composer is active.
  let glmProvider: string = CANDIDATE_PROVIDER_IDS[0];

  const targetTrack = newTrack();
  const glmTrack = newTrack();

  const glmTarget = (): string | undefined =>
    pinned() ||
    isGlmAlias(targetTrack.id) ||
    targetTrack.record !== null ||
    !Composer.Active()
      ? undefined
      : glmProvider;

  /**
   * The real probe: `Server.RpcAsync` → `POST /api/rpc/<id>/status`, the
   * `server-rpc` capability. `missing` marks the channel's definitive
   * "no quota RPC under this id" answer (the slow retry cadence).
   */
  const fetchQuota = async (
    id: string,
  ): Promise<{ record: ExternalQuotaRecord | null; missing: boolean }> => {
    const idl = id.trim().toLowerCase();
    if (!idl) return NOTHING;
    let res: ServerResponse | null | undefined;
    try {
      res = await Server.RpcAsync(quotaRpcId(idl), "status", {});
    } catch {
      return NOTHING;
    }
    if (!res || !res.ok) {
      const text = `${res?.error ?? ""} ${res?.text ?? ""}`;
      const missing =
        res?.status === 404 ||
        /unavailable|method_not_found|not_found|not found/i.test(text);
      return { record: null, missing };
    }
    const body = res.json as { output?: unknown } | undefined;
    const output =
      body && typeof body === "object" && "output" in body ? body.output : body;
    return { record: validateSnapshot(output, idl), missing: false };
  };

  const scheduleProbe = (track: Track, token: number, seconds: number) => {
    track.timer = task.delay(seconds, () => {
      void probe(track, token);
    });
  };

  const probe = async (track: Track, token: number) => {
    const id = track.id;
    if (id === undefined || token !== track.token) return;
    const { record: rec, missing } = await probeWithTimeout(fetchQuota, id);
    if (id !== track.id || token !== track.token) return; // retargeted mid-flight
    track.settled = true;
    track.record = rec;
    if (rec) {
      lastRecords.set(id, rec);
      failed.delete(id);
      learn(rec.provider, rec.label); // passive learning
    } else {
      failed.set(id, Date.now());
    }
    // Three cadences: data → the normal poll; a refused call (no quota RPC
    // under this id) → the slow missing cadence; any other failure → backoff.
    scheduleProbe(
      track,
      token,
      (rec
        ? EXTERNAL_RECORD_POLL_MS
        : missing
          ? MISSING_RPC_BACKOFF_MS
          : EXTERNAL_FAILURE_BACKOFF_MS) / 1000,
    );
    bump();
  };

  /** Retarget a track: cancel its timer, drop the previous snapshot, show the
   * cached one at once and probe on the backoff remainder. Idempotent. */
  const startTrack = (track: Track, id: string | undefined) => {
    if (track.id === id) return;
    track.id = id;
    if (track.timer !== undefined) {
      track.timer.cancel();
      track.timer = undefined;
    }
    const token = track.token + 1;
    track.token = token;
    if (id === undefined) {
      track.record = null;
      track.settled = true;
      return;
    }
    const cached = lastRecords.get(id) ?? null;
    track.record = cached;
    track.settled = cached !== null;
    // A target still in backoff waits out the remainder before its first probe.
    const wait =
      (failed.get(id) ?? 0) + EXTERNAL_FAILURE_BACKOFF_MS - Date.now();
    scheduleProbe(track, token, wait > 0 ? wait / 1000 : 0);
  };

  /** Merge a confirmed source into the learned map — one entry per display
   * label, so a writer answering several ids with the same snapshot (the
   * server part registers one RPC per GLM alias) collapses into one entry. */
  const learn = (provider: string, label: string) => {
    const cur = sourcesStore.Get();
    if (cur[provider]?.label === label) return;
    if (Object.values(cur).some((v) => v.label === label)) return;
    const next = { ...cur, [provider]: { label, ts: Date.now() } };
    sourcesStore.Set(next);
  };

  const record = (): ExternalQuotaRecord | null =>
    targetTrack.record ?? glmTrack.record;
  const settled = (): boolean => targetTrack.settled && glmTrack.settled;

  const sources = (): PinCandidate[] => {
    const learned = Object.entries(sourcesStore.Get())
      .sort((a, b) => a[1].ts - b[1].ts)
      .map(([id, v]) => ({ id, label: v.label || id }));
    // A pin whose source is gone still lists, by its raw id, so the switcher
    // shows what is pinned instead of silently dropping it.
    const p = pinned();
    if (p && !learned.some((c) => c.id === p))
      learned.push({ id: p, label: p });
    return learned;
  };

  const pinKnown = (): boolean => {
    const p = pinned();
    return p === null || sourcesStore.Get()[p] !== undefined;
  };

  // -- discovery ---------------------------------------------------------------

  let sweepDone = false;

  /** Probe every host-listed provider once, so sources are discoverable
   * without being selected first. Ids already learned are skipped; a provider
   * hot-loaded later joins via passive learning the moment its model is
   * selected. Runs at most once per window (per server connection). */
  const discover = () => {
    if (sweepDone) return;
    sweepDone = true;
    void task.spawn(async () => {
      try {
        const res = await Server.RequestAsync("GET", "/api/provider");
        const ids = providerIds(res?.json);
        const found = CANDIDATE_PROVIDER_IDS.find((c) => ids.includes(c));
        if (found) glmProvider = found;
        const known = new Set(Object.keys(sourcesStore.Get()));
        for (const id of ids) {
          if (known.has(id) || id.length > 48 || /\s/.test(id)) continue;
          void probeWithTimeout(fetchQuota, id).then(({ record: rec }) => {
            if (!rec) return;
            lastRecords.set(id, rec);
            learn(rec.provider, rec.label);
          });
        }
      } catch {
        // no provider list → passive learning still fills the switcher
      }
      startTrack(targetTrack, targetId());
      startTrack(glmTrack, glmTarget());
      bump();
    });
  };

  // -- reader facade -------------------------------------------------------------

  const reader: QuotaReader = {
    record,
    settled,
    pinned,
    pinKnown,
    sources,
    rev: () => rev,
    versionKey() {
      const rec = record();
      return [
        rev,
        targetTrack.id ?? "",
        glmTrack.id ?? "",
        rec ? `${rec.provider}:${rec.ts}:${rec.groups.length}` : "",
        settled() ? "s" : "",
        pinStore.Version(),
        sourcesStore.Version(),
      ].join("|");
    },
    t: (key) => getTranslations(zh())[key],
    zh,
    sync() {
      startTrack(targetTrack, targetId());
      startTrack(glmTrack, glmTarget());
    },
    ensureSweep() {
      // Deferred one-shot sweep: run it once a session screen exists (window
      // boot / Home has no composer yet) — the same deferral as the legacy
      // reader's `createKeyed` gate.
      if (!sweepDone && Composer.Active()) discover();
    },
    select(id) {
      // An explicit choice probes at once, even right after a failure.
      if (id !== null) failed.delete(id);
      pinStore.Set({ provider: id });
      startTrack(targetTrack, targetId());
      startTrack(glmTrack, glmTarget());
      bump();
    },
    start() {
      // The panel's clock: re-derives the countdown lines between probes.
      const tick = () => {
        bump();
        task.delay(EXTERNAL_RECORD_POLL_MS / 1000, tick);
      };
      task.delay(EXTERNAL_RECORD_POLL_MS / 1000, tick);
      // Cross-window pin edits retarget at once; store changes redraw.
      pinStore.Changed.Connect(() => {
        startTrack(targetTrack, targetId());
        startTrack(glmTrack, glmTarget());
        bump();
      });
      sourcesStore.Changed.Connect(bump);
      // A fresh server connection invalidates the sweep (the provider list
      // and every RPC live behind it) and redraws.
      Server.Connected.Connect((live) => {
        if (live) {
          sweepDone = false;
          reader.ensureSweep();
        }
        bump();
      });
      // Boot-time sync + sweep for windows that open straight onto a session.
      reader.sync();
      reader.ensureSweep();
    },
    invalidate: bump,
  };

  return reader;
}
