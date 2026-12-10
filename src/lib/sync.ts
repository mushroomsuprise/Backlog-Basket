import { goalFootline, goalProgress, withinLastWeek } from "./logic";
import { readAccount, writeAccount, type Account } from "./persist";
import type { AppData, Game } from "./types";

/**
 * Cloud sync through the Backlog Basket API (Cloudflare Worker + D1, see worker/).
 *
 * Each install makes its own random user id and a recovery code on first run
 * and keeps them in local storage. The recovery code is the account's secret:
 * the Worker stores a hash of it the first time it sees the id and only accepts
 * writes for that id with the same code. Typing the code on another install
 * restores the basket. Nothing privileged ships with the app; the API address
 * is public.
 */

/** The production sync API, built into every copy of the app. */
const DEFAULT_API_URL = "https://backlog-basket-api.backlog-basket.workers.dev";

// VITE_API_URL (in .env) optionally points a dev build somewhere else, e.g. a local `npm run api:dev`.
const API_URL = (import.meta.env.VITE_API_URL?.trim() || DEFAULT_API_URL).replace(/\/+$/, "");
const TIMEOUT_MS = 15_000;

export const syncConfigured = Boolean(API_URL);

export type SyncStatus = "local" | "connecting" | "syncing" | "synced" | "offline" | "error";

/* ---------- recovery codes ---------- */

// Crockford base32: no I, L, O or U, so codes are easy to read back and type.
const CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const CODE_LENGTH = 25; // 125 random bits
const CODE_RE = /^[0-9A-HJKMNP-TV-Z]{25}$/;

function newCode(): string {
  // 256 is a multiple of 32, so `byte % 32` is unbiased.
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  return Array.from(bytes, (b) => CODE_ALPHABET[b % 32]).join("");
}

/** Cleans up a typed code (spaces, dashes, lowercase, O/I/L look-alikes); null if it isn't one. */
export function normalizeCode(input: string): string | null {
  const code = input
    .toUpperCase()
    .replace(/[\s-]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
  return CODE_RE.test(code) ? code : null;
}

/** "ABCDE-FGHJK-..." for display. */
export function formatCode(code: string): string {
  return code.match(/.{1,5}/g)?.join("-") ?? code;
}

/* ---------- account ---------- */

let accountPromise: Promise<Account> | null = null;

/** Loads this install's account, creating it on first use. */
function account(): Promise<Account> {
  accountPromise ??= (async () => {
    const saved = await readAccount();
    if (saved?.uid && saved.secret && CODE_RE.test(saved.secret)) return saved;
    const created = { uid: crypto.randomUUID(), secret: newCode() };
    await writeAccount(created);
    return created;
  })().catch((e) => {
    accountPromise = null;
    throw e;
  });
  return accountPromise;
}

/** This install's recovery code, formatted for display. */
export async function recoveryCode(): Promise<string> {
  return formatCode((await account()).secret);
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
    if (e instanceof DOMException && e.name === "AbortError") throw new Error("The sync server took too long to answer.");
    if (e instanceof TypeError) throw new Error("Couldn't reach the sync server. Check your connection.");
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Looks up the basket saved under a recovery code. On success this install
 * switches to that account and the saved app state is returned; the caller
 * replaces local data with it.
 */
export async function restoreFromCode(input: string): Promise<AppData> {
  const code = normalizeCode(input);
  if (!code) throw new Error("That doesn't look like a recovery code. It has 25 letters and numbers.");
  const res = await api("/v1/recover", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code }),
  });
  const { uid, state } = (await res.json()) as { uid: string; state: AppData };
  const restored = { uid, secret: code };
  await writeAccount(restored);
  accountPromise = Promise.resolve(restored);
  return state;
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
 * Sends the full private state, the public player snapshot and any completed
 * games still in the outbox, in one request. Returns the outbox ids that were
 * handled, so the caller can clear them.
 */
export async function pushSync(data: AppData): Promise<string[]> {
  const { uid, secret } = await account();
  const completed = new Map(data.games.filter((g) => g.completedAt !== null).map((g) => [g.id, g]));
  // The API takes up to 50 per request; any extra go in the next sync.
  const toSend = data.outbox.filter((id) => completed.has(id)).slice(0, 50);
  const completions = toSend.map((id) => completionRecord(completed.get(id)!));

  await api("/v1/sync", {
    method: "POST",
    headers: { Authorization: `Bearer ${uid}.${secret}`, "Content-Type": "application/json" },
    body: JSON.stringify({ state: data, player: playerSnapshot(data), completions }),
  });
  // Sent ids are done, and so are ids whose game is gone or no longer completed.
  const sent = new Set(toSend);
  return data.outbox.filter((id) => sent.has(id) || !completed.has(id));
}
