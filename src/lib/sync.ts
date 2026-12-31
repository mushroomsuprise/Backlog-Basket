import { goalFootline, goalProgress, withinLastWeek } from "./logic";
import { readAccount, readPendingDeletes, writeAccount, writePendingDeletes, type Account } from "./persist";
import type { AppData, Game } from "./types";

/**
 * Optional 4-8Live connection through the Backlog Basket API (Cloudflare Worker
 * + D1, see worker/).
 *
 * The app is offline by default: the basket lives in the local store
 * (persist.ts) and nothing is sent anywhere. When the user turns on
 * "Connect to 4-8Live", each change uploads a public snapshot (Twitch name,
 * current games with goal progress, stats) and any games completed while
 * connected to POST /v1/report. The private basket is never uploaded; backups
 * are files (backup.ts). The public GET /v1/players and /v1/completions feeds
 * keep their format, so stream overlays read them unchanged.
 *
 * Each install makes a random user id and secret on first upload and keeps
 * them locally; the Worker stores a hash of the secret the first time it sees
 * the id and only accepts writes for that id with the same secret.
 *
 * Disconnecting deletes everything 4-8Live stores for the install. The identity
 * is retired into a saved queue first, so the delete survives being offline or
 * quitting the app; connecting again starts a new identity.
 */

/** The production 4-8Live API, built into every copy of the app. */
const DEFAULT_API_URL = "https://backlog-basket-api.backlog-basket.workers.dev";

// VITE_API_URL (in .env) optionally points a dev build somewhere else, e.g. a local `npm run api:dev`.
const API_URL = (import.meta.env.VITE_API_URL?.trim() || DEFAULT_API_URL).replace(/\/+$/, "");
const TIMEOUT_MS = 15_000;

export const syncConfigured = Boolean(API_URL);

/**
 * "off" = not connected to 4-8Live (the default); "no-network" = connected but the computer is offline.
 * "deleting" / "delete-waiting" = disconnected, and the uploaded data is being / still has to be deleted.
 */
export type SyncStatus =
  | "off"
  | "connecting"
  | "syncing"
  | "synced"
  | "no-network"
  | "error"
  | "deleting"
  | "delete-waiting";

/* ---------- install identity ---------- */

// Crockford base32 (no I, L, O or U). The Worker checks this exact format.
const CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const CODE_LENGTH = 25; // 125 random bits
const CODE_RE = /^[0-9A-HJKMNP-TV-Z]{25}$/;
const UID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function newCode(): string {
  // 256 is a multiple of 32, so `byte % 32` is unbiased.
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  return Array.from(bytes, (b) => CODE_ALPHABET[b % 32]).join("");
}

export function isAccount(a: unknown): a is Account {
  const o = a as Partial<Account> | null;
  return !!o && typeof o.uid === "string" && UID_RE.test(o.uid) && typeof o.secret === "string" && CODE_RE.test(o.secret);
}

let accountPromise: Promise<Account> | null = null;

/** Loads this install's identity, creating it on first use. */
function account(): Promise<Account> {
  accountPromise ??= (async () => {
    const saved = await readAccount();
    if (isAccount(saved)) return saved;
    const created = { uid: crypto.randomUUID(), secret: newCode() };
    await writeAccount(created);
    return created;
  })().catch((e) => {
    accountPromise = null;
    throw e;
  });
  return accountPromise;
}

/** The saved identity, if this install ever made one (never creates one). */
export async function savedAccount(): Promise<Account | null> {
  const saved = await readAccount();
  return isAccount(saved) ? saved : null;
}

/** Switches this install to an identity from a backup file, so 4-8Live keeps the same player. */
export async function adoptAccount(next: Account): Promise<void> {
  await writeAccount(next);
  accountPromise = Promise.resolve(next);
}

let queueWrite: Promise<void> = Promise.resolve();

/** Changes the delete queue one update at a time, so overlapping changes can't lose an entry. */
function updatePendingDeletes(change: (queued: Account[]) => Account[]): Promise<void> {
  const run = queueWrite.then(async () => writePendingDeletes(change(await readPendingDeletes())));
  queueWrite = run.catch(() => {});
  return run;
}

/** Drops this install's identity and queues its 4-8Live data for deletion. */
export async function retireAccount(): Promise<void> {
  const current = accountPromise ? await accountPromise.catch(() => null) : await savedAccount();
  if (!current) return;
  // Queue before forgetting it: without the secret the data could never be deleted.
  await updatePendingDeletes((queued) => [...queued.filter((a) => a.uid !== current.uid), current]);
  await writeAccount(null);
  accountPromise = null;
}

export async function hasPendingDeletes(): Promise<boolean> {
  return (await readPendingDeletes()).length > 0;
}

/** Deletes the 4-8Live data of every retired identity. Throws if one fails; it stays queued. */
export async function deletePending(): Promise<void> {
  for (const { uid, secret } of await readPendingDeletes()) {
    await api("/v1/account", { method: "DELETE", headers: { Authorization: `Bearer ${uid}.${secret}` } });
    await updatePendingDeletes((queued) => queued.filter((a) => a.uid !== uid));
  }
}

async function api(path: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${API_URL}${path}`, { ...init, signal: controller.signal });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(body?.error ?? `Request failed (HTTP ${res.status}).`);
    }
    return res;
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw new Error("4-8Live took too long to answer.");
    if (e instanceof TypeError) throw new Error("Couldn't reach 4-8Live. Check your connection.");
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

function goalSummary(game: Game) {
  const g = game.goal;
  const p = goalProgress(g);
  if (!g || !p) return null;
  const foot = goalFootline(g);
  return {
    title: g.title,
    kind: g.kind,
    done: p.done,
    total: p.total,
    percent: p.percent,
    unit: g.kind === "counter" ? g.unit : "",
    next: g.kind === "steps" && foot.label ? foot.value : null,
  };
}

/** Public, display-ready snapshot used by stream panels. */
function playerSnapshot(data: AppData) {
  const byId = new Map(data.games.map((g) => [g.id, g]));
  const open = data.games.filter((g) => g.completedAt === null);
  const done = data.games.filter((g) => g.completedAt !== null);
  return {
    twitchUsername: data.twitchUsername,
    current: data.active.flatMap((id, slot) => {
      const g = id ? byId.get(id) : undefined;
      return g ? [{ slot, gameId: g.id, title: g.title, category: g.category, goal: goalSummary(g) }] : [];
    }),
    stats: {
      inBasket: open.length,
      low: open.filter((g) => g.category === "low").length,
      high: open.filter((g) => g.category === "high").length,
      completed: done.length,
      completedThisWeek: done.filter((g) => withinLastWeek(g.completedAt)).length,
    },
  };
}

function completionRecord(game: Game) {
  return {
    gameId: game.id,
    title: game.title,
    category: game.category,
    goal: goalSummary(game),
    addedAt: game.addedAt,
    completedAt: game.completedAt,
  };
}

/**
 * Uploads the public player snapshot, any completed games still in the outbox,
 * and the ids of finished games that were removed, in one request. Returns the
 * outbox and removed ids that were handled, so the caller can clear them.
 */
export async function pushReport(data: AppData): Promise<{ outbox: string[]; removed: string[] }> {
  const { uid, secret } = await account();
  const completed = new Map(data.games.filter((g) => g.completedAt !== null).map((g) => [g.id, g]));
  // The API takes up to 50 per request; any extra go in the next upload.
  const toSend = data.outbox.filter((id) => completed.has(id)).slice(0, 50);
  const completions = toSend.map((id) => completionRecord(completed.get(id)!));

  const removed = data.removed.slice(0, 50);

  await api("/v1/report", {
    method: "POST",
    headers: { Authorization: `Bearer ${uid}.${secret}`, "Content-Type": "application/json" },
    body: JSON.stringify({ player: playerSnapshot(data), completions, ...(removed.length ? { removed } : {}) }),
  });
  // Sent ids are done, and so are ids whose game is gone or no longer completed.
  const sent = new Set(toSend);
  return { outbox: data.outbox.filter((id) => sent.has(id) || !completed.has(id)), removed };
}
