/**
 * Backlog Basket API: a Cloudflare Worker in front of a D1 database.
 *
 *   POST /v1/report                (auth) save the public snapshot and new completions, drop removed ones (current app)
 *   POST /v1/sync                  (auth) same, plus the full app state as a backup (older app versions)
 *   POST /v1/recover               body { code }: returns { uid, state } for that recovery code (older apps)
 *   DELETE /v1/account             (auth) delete everything stored for this uid (disconnecting in the app)
 *   GET  /v1/players               public: everyone's current games, newest first
 *        ?login=<twitch>           only players using that Twitch name
 *        ?limit=1..500             default 200
 *   GET  /v1/completions           public: finished games, newest first
 *        ?uid=<uid> | ?login=<twitch>
 *        ?limit=1..100             default 20
 *
 * The app is local-first: its basket lives on the user's computer, and only
 * installs the user connects to 4-8Live call /v1/report. Older versions used
 * /v1/sync, which also stored the private app state for recovery codes.
 *
 * Auth: each app install makes a random uid and a secret code and sends
 * `Authorization: Bearer <uid>.<code>`. The first write for a uid stores a
 * SHA-256 hash of the code; later writes must present the same code. The code
 * is 25 Crockford base32 characters (125 random bits). Nothing
 * privileged ships with the app. This Worker is the security boundary, so every
 * write is validated here (same rules the old firestore.rules enforced).
 *
 * Public responses are cached in memory for a few seconds so a stream overlay
 * with many viewers costs few D1 reads.
 */

const TWITCH_RE = /^[A-Za-z0-9_]{4,25}$/;
const AUTH_RE = /^Bearer ([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([0-9A-HJKMNP-TV-Z]{25})$/;
const CODE_RE = /^[0-9A-HJKMNP-TV-Z]{25}$/;
const UID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_BODY_BYTES = 512 * 1024;
const MAX_STATE_CHARS = 400 * 1024;
const MAX_GAMES = 1000;
const MAX_COMPLETIONS_PER_SYNC = 50;
const PUBLIC_TTL_SECONDS = 15;
const STAT_KEYS = ["inBasket", "low", "high", "completed", "completedThisWeek"] as const;
const GOAL_KEYS = ["title", "kind", "done", "total", "percent", "unit", "next"];

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Max-Age": "86400",
};

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS, ...headers },
  });
}

/* ---------- validation ---------- */

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isInt = (v: unknown, min: number, max: number): v is number =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const isStr = (v: unknown, max: number, min = 0): v is string =>
  typeof v === "string" && v.length >= min && v.length <= max;
const onlyKeys = (o: Obj, keys: readonly string[]): boolean => Object.keys(o).every((k) => keys.includes(k));
const isCategory = (v: unknown): v is "low" | "high" => v === "low" || v === "high";

function check(ok: boolean, message: string): asserts ok {
  if (!ok) throw new HttpError(400, message);
}

type GoalSummary = {
  title: string;
  kind: "steps" | "counter";
  done: number;
  total: number;
  percent: number;
  unit: string;
  next: string | null;
};

function parseGoal(g: unknown, where: string): GoalSummary | null {
  if (g === null || g === undefined) return null;
  check(isObj(g) && onlyKeys(g, GOAL_KEYS), `${where}: invalid goal.`);
  check(isStr(g.title, 80), `${where}: goal title must be at most 80 characters.`);
  check(g.kind === "steps" || g.kind === "counter", `${where}: goal kind must be steps or counter.`);
  check(isInt(g.done, 0, 1e9) && isInt(g.total, 0, 1e9), `${where}: goal done/total must be whole numbers.`);
  check(isInt(g.percent, 0, 100), `${where}: goal percent must be 0-100.`);
  check(isStr(g.unit ?? "", 30), `${where}: goal unit must be at most 30 characters.`);
  check(g.next == null || isStr(g.next, 120), `${where}: goal next step must be at most 120 characters.`);
  return {
    title: g.title,
    kind: g.kind,
    done: g.done,
    total: g.total,
    percent: g.percent,
    unit: (g.unit as string | undefined) ?? "",
    next: (g.next as string | null | undefined) ?? null,
  };
}

function parsePlayer(p: unknown) {
  check(isObj(p) && onlyKeys(p, ["twitchUsername", "current", "stats"]), "player: invalid shape.");
  check(isStr(p.twitchUsername, 25) && TWITCH_RE.test(p.twitchUsername), "player: invalid Twitch username.");
  check(Array.isArray(p.current) && p.current.length <= 3, "player: current must be a list of up to 3 games.");
  const current = p.current.map((c: unknown, i: number) => {
    const where = `player.current[${i}]`;
    check(isObj(c) && onlyKeys(c, ["slot", "gameId", "title", "category", "goal"]), `${where}: invalid shape.`);
    check(isInt(c.slot, 0, 2), `${where}: slot must be 0-2.`);
    check(isStr(c.gameId, 64) && ID_RE.test(c.gameId), `${where}: invalid game id.`);
    check(isStr(c.title, 120, 1), `${where}: title must be 1-120 characters.`);
    check(isCategory(c.category), `${where}: category must be low or high.`);
    return { slot: c.slot, gameId: c.gameId, title: c.title, category: c.category, goal: parseGoal(c.goal, where) };
  });
  check(isObj(p.stats) && onlyKeys(p.stats, STAT_KEYS), "player: invalid stats.");
  const stats = {} as Record<(typeof STAT_KEYS)[number], number>;
  for (const k of STAT_KEYS) {
    const v = p.stats[k] ?? 0;
    check(isInt(v, 0, 1e6), `player.stats.${k} must be a whole number.`);
    stats[k] = v;
  }
  return {
    twitchUsername: p.twitchUsername,
    twitchLogin: p.twitchUsername.toLowerCase(),
    current,
    stats,
  };
}

function parseCompletion(c: unknown, i: number, now: number) {
  const where = `completions[${i}]`;
  check(
    isObj(c) && onlyKeys(c, ["gameId", "title", "category", "goal", "addedAt", "completedAt"]),
    `${where}: invalid shape.`,
  );
  check(isStr(c.gameId, 64) && ID_RE.test(c.gameId), `${where}: invalid game id.`);
  check(isStr(c.title, 120, 1), `${where}: title must be 1-120 characters.`);
  check(isCategory(c.category), `${where}: category must be low or high.`);
  const latest = now + 24 * 3600 * 1000; // allow for clock skew
  check(isInt(c.addedAt, 0, latest) && isInt(c.completedAt, 0, latest), `${where}: invalid timestamps.`);
  return {
    gameId: c.gameId,
    title: c.title,
    category: c.category,
    goal: parseGoal(c.goal, where),
    addedAt: c.addedAt,
    completedAt: c.completedAt,
  };
}

async function readBody(req: Request): Promise<Obj> {
  const declared = Number(req.headers.get("Content-Length") ?? 0);
  if (declared > MAX_BODY_BYTES) throw new HttpError(413, "Request body too large.");
  const text = await req.text();
  if (text.length > MAX_BODY_BYTES) throw new HttpError(413, "Request body too large.");
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new HttpError(400, "Body must be JSON.");
  }
  check(isObj(body), "Body must be a JSON object.");
  return body;
}

/* ---------- auth ---------- */

async function sha256Hex(s: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function sameHex(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  return x.byteLength === y.byteLength && crypto.subtle.timingSafeEqual(x, y);
}

/** Normalizes a typed recovery code: drops spaces/dashes, uppercases, fixes O/I/L look-alikes. */
function normalizeCode(input: string): string | null {
  const code = input
    .toUpperCase()
    .replace(/[\s-]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
  return CODE_RE.test(code) ? code : null;
}

async function authenticate(req: Request): Promise<{ uid: string; hash: string }> {
  const m = AUTH_RE.exec(req.headers.get("Authorization") ?? "");
  if (!m) throw new HttpError(401, "Missing or malformed Authorization header.");
  return { uid: m[1], hash: await sha256Hex(m[2]) };
}

/* ---------- handlers ---------- */

/** Empty app state stored for installs that never send one (report-only); /v1/recover treats it as no backup. */
const NO_STATE = "{}";

/**
 * Shared by /v1/report (`withState` false) and /v1/sync (true). Without state,
 * an existing user's stored backup is left as it is and a new user gets NO_STATE.
 */
async function writeUpload(req: Request, env: Env, withState: boolean): Promise<Response> {
  const { uid, hash } = await authenticate(req);
  const body = await readBody(req);
  check(
    onlyKeys(body, withState ? ["state", "player", "completions"] : ["player", "completions", "removed"]),
    "Unexpected fields in body.",
  );

  let state: string | null = null;
  if (withState) {
    check(isObj(body.state) && Array.isArray(body.state.games), "state: must be an object with a games list.");
    check(body.state.games.length <= MAX_GAMES, `state: at most ${MAX_GAMES} games.`);
    state = JSON.stringify(body.state);
    check(state.length <= MAX_STATE_CHARS, "state: too large.");
  }

  const player = parsePlayer(body.player);
  const now = Date.now();
  const rawCompletions = body.completions ?? [];
  check(
    Array.isArray(rawCompletions) && rawCompletions.length <= MAX_COMPLETIONS_PER_SYNC,
    `completions: at most ${MAX_COMPLETIONS_PER_SYNC} per request.`,
  );
  const completions = rawCompletions.map((c, i) => parseCompletion(c, i, now));

  // Finished games the user has since removed from the app.
  const removed = body.removed ?? [];
  check(
    Array.isArray(removed) && removed.length <= MAX_COMPLETIONS_PER_SYNC,
    `removed: at most ${MAX_COMPLETIONS_PER_SYNC} per request.`,
  );
  check(removed.every((id) => isStr(id, 64) && ID_RE.test(id)), "removed: invalid game id.");

  const existing = await env.DB.prepare("SELECT secret_hash FROM users WHERE uid = ?")
    .bind(uid)
    .first<{ secret_hash: string }>();
  if (existing && !sameHex(existing.secret_hash, hash)) {
    throw new HttpError(401, "Wrong secret for this user id.");
  }

  // The WHERE clauses re-check ownership inside the write itself.
  const userWrite =
    state !== null
      ? env.DB.prepare(
          `INSERT INTO users (uid, secret_hash, state, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?4)
           ON CONFLICT (uid) DO UPDATE SET state = excluded.state, updated_at = excluded.updated_at
           WHERE users.secret_hash = excluded.secret_hash`,
        ).bind(uid, hash, state, now)
      : env.DB.prepare(
          `INSERT INTO users (uid, secret_hash, state, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?4)
           ON CONFLICT (uid) DO UPDATE SET updated_at = excluded.updated_at
           WHERE users.secret_hash = excluded.secret_hash`,
        ).bind(uid, hash, NO_STATE, now);

  await env.DB.batch([
    userWrite,
    env.DB.prepare(
      `INSERT INTO players (uid, twitch_username, twitch_login, current, stats, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6)
       ON CONFLICT (uid) DO UPDATE SET twitch_username = excluded.twitch_username,
         twitch_login = excluded.twitch_login, current = excluded.current,
         stats = excluded.stats, updated_at = excluded.updated_at`,
    ).bind(
      uid,
      player.twitchUsername,
      player.twitchLogin,
      JSON.stringify(player.current),
      JSON.stringify(player.stats),
      now,
    ),
    ...removed.map((id) => env.DB.prepare("DELETE FROM completions WHERE uid = ? AND game_id = ?").bind(uid, id)),
    ...completions.map((c) =>
      env.DB.prepare(
        `INSERT INTO completions (uid, game_id, title, category, twitch_username, twitch_login, goal,
           added_at, completed_at, recorded_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
         ON CONFLICT (uid, game_id) DO UPDATE SET title = excluded.title, category = excluded.category,
           twitch_username = excluded.twitch_username, twitch_login = excluded.twitch_login,
           goal = excluded.goal, added_at = excluded.added_at, completed_at = excluded.completed_at,
           recorded_at = excluded.recorded_at`,
      ).bind(
        uid,
        c.gameId,
        c.title,
        c.category,
        player.twitchUsername,
        player.twitchLogin,
        c.goal ? JSON.stringify(c.goal) : null,
        c.addedAt,
        c.completedAt,
        now,
      ),
    ),
  ]);

  publicCache.clear();
  return json({ ok: true, updatedAt: now, recorded: completions.map((c) => c.gameId) });
}

/**
 * Deletes a user's backup, public player and completions. Succeeds when there
 * is nothing stored, so the app can safely retry after a lost response.
 */
async function deleteAccount(req: Request, env: Env): Promise<Response> {
  const { uid, hash } = await authenticate(req);
  const existing = await env.DB.prepare("SELECT secret_hash FROM users WHERE uid = ?")
    .bind(uid)
    .first<{ secret_hash: string }>();
  if (existing && !sameHex(existing.secret_hash, hash)) {
    throw new HttpError(401, "Wrong secret for this user id.");
  }
  if (existing) {
    // Children first; each statement re-checks ownership inside the write itself.
    const owned = "uid = (SELECT uid FROM users WHERE uid = ?1 AND secret_hash = ?2)";
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM completions WHERE ${owned}`).bind(uid, hash),
      env.DB.prepare(`DELETE FROM players WHERE ${owned}`).bind(uid, hash),
      env.DB.prepare("DELETE FROM users WHERE uid = ?1 AND secret_hash = ?2").bind(uid, hash),
    ]);
    publicCache.clear();
  }
  return json({ ok: true });
}

async function recover(req: Request, env: Env): Promise<Response> {
  const body = await readBody(req);
  check(onlyKeys(body, ["code"]) && typeof body.code === "string" && body.code.length <= 64, "Body must be { code }.");
  const code = normalizeCode(body.code);
  check(code !== null, "That doesn't look like a recovery code. It has 25 letters and numbers.");
  const row = await env.DB.prepare("SELECT uid, state, updated_at FROM users WHERE secret_hash = ?")
    .bind(await sha256Hex(code))
    .first<{ uid: string; state: string; updated_at: number }>();
  const state = row ? (JSON.parse(row.state) as Obj) : null;
  // Report-only installs (current app) have no stored basket to recover.
  if (!row || !state || !Array.isArray(state.games)) throw new HttpError(404, "No basket found for that recovery code.");
  return json({ uid: row.uid, code, state, updatedAt: row.updated_at });
}

function limitParam(url: URL, fallback: number, max: number): number {
  const raw = url.searchParams.get("limit");
  if (raw === null) return fallback;
  const n = Number(raw);
  check(Number.isInteger(n) && n >= 1 && n <= max, `limit must be 1-${max}.`);
  return n;
}

function loginParam(url: URL): string | null {
  const login = url.searchParams.get("login");
  if (login === null) return null;
  check(TWITCH_RE.test(login), "login must be a Twitch username.");
  return login.toLowerCase();
}

type PlayerRow = {
  uid: string;
  twitch_username: string;
  twitch_login: string;
  current: string;
  stats: string;
  updated_at: number;
};

async function listPlayers(url: URL, env: Env): Promise<unknown> {
  const limit = limitParam(url, 200, 500);
  const login = loginParam(url);
  const cols = "uid, twitch_username, twitch_login, current, stats, updated_at";
  const stmt = login
    ? env.DB.prepare(`SELECT ${cols} FROM players WHERE twitch_login = ? ORDER BY updated_at DESC LIMIT ?`).bind(
        login,
        limit,
      )
    : env.DB.prepare(`SELECT ${cols} FROM players ORDER BY updated_at DESC LIMIT ?`).bind(limit);
  const { results } = await stmt.all<PlayerRow>();
  return results.map((r) => ({
    uid: r.uid,
    twitchUsername: r.twitch_username,
    twitchLogin: r.twitch_login,
    current: JSON.parse(r.current),
    stats: JSON.parse(r.stats),
    updatedAt: r.updated_at,
  }));
}

type CompletionRow = {
  uid: string;
  game_id: string;
  title: string;
  category: string;
  twitch_username: string;
  twitch_login: string;
  goal: string | null;
  added_at: number;
  completed_at: number;
  recorded_at: number;
};

async function listCompletions(url: URL, env: Env): Promise<unknown> {
  const limit = limitParam(url, 20, 100);
  const login = loginParam(url);
  const uid = url.searchParams.get("uid");
  check(uid === null || UID_RE.test(uid), "uid is not valid.");
  const sql = "SELECT * FROM completions";
  const order = "ORDER BY completed_at DESC LIMIT ?";
  const stmt = uid
    ? env.DB.prepare(`${sql} WHERE uid = ? ${order}`).bind(uid, limit)
    : login
      ? env.DB.prepare(`${sql} WHERE twitch_login = ? ${order}`).bind(login, limit)
      : env.DB.prepare(`${sql} ${order}`).bind(limit);
  const { results } = await stmt.all<CompletionRow>();
  return results.map((r) => ({
    uid: r.uid,
    gameId: r.game_id,
    title: r.title,
    category: r.category,
    twitchUsername: r.twitch_username,
    twitchLogin: r.twitch_login,
    goal: r.goal ? JSON.parse(r.goal) : null,
    addedAt: r.added_at,
    completedAt: r.completed_at,
    recordedAt: r.recorded_at,
  }));
}

/* ---------- public read cache ---------- */

// Per-isolate memory cache. Cleared on every sync this isolate handles; other
// isolates may serve data up to PUBLIC_TTL_SECONDS old, which is fine for overlays.
const publicCache = new Map<string, { expires: number; body: string }>();

async function cachedPublic(url: URL, load: () => Promise<unknown>): Promise<Response> {
  const key = url.pathname + url.search;
  const now = Date.now();
  let hit = publicCache.get(key);
  if (!hit || hit.expires <= now) {
    if (publicCache.size > 200) publicCache.clear();
    hit = { expires: now + PUBLIC_TTL_SECONDS * 1000, body: JSON.stringify(await load()) };
    publicCache.set(key, hit);
  }
  return new Response(hit.body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": `public, max-age=${PUBLIC_TTL_SECONDS}`,
      ...CORS,
    },
  });
}

/* ---------- router ---------- */

export default {
  async fetch(req, env): Promise<Response> {
    try {
      if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
      const url = new URL(req.url);
      const path = url.pathname.replace(/\/+$/, "") || "/";
      const route = `${req.method} ${path}`;

      if (route === "POST /v1/report") return await writeUpload(req, env, false);
      if (route === "POST /v1/sync") return await writeUpload(req, env, true);
      if (route === "POST /v1/recover") return await recover(req, env);
      if (route === "DELETE /v1/account") return await deleteAccount(req, env);
      if (route === "GET /v1/players") return await cachedPublic(url, () => listPlayers(url, env));
      if (route === "GET /v1/completions") return await cachedPublic(url, () => listCompletions(url, env));
      if (route === "GET /") return json({ name: "backlog-basket-api", ok: true });
      throw new HttpError(404, "Not found.");
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: "Server error." }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
