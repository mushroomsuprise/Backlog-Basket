import type { FirebaseApp } from "firebase/app";
import type { Auth } from "firebase/auth";
import type { Firestore } from "firebase/firestore";
import { goalFootline, goalProgress, withinLastWeek } from "./logic";
import type { AppData, Game } from "./types";

/**
 * Firestore layout (see firestore.rules):
 *
 *   users/{uid}                          private: full app state, owner only
 *   players/{uid}                        public: twitch name, current 3 games + goal progress, stats
 *   players/{uid}/completions/{gameId}   public: one doc per completed game
 *
 * A stream panel can list everyone's current games from `players`, and
 * everyone's finished games with a collection-group query on `completions`.
 *
 * Auth is Firebase Anonymous Auth: every install signs in as its own user and
 * the rules only let it write documents under its own uid. Nothing secret
 * ships with the app; the web config below is a public project identifier.
 */

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
};

export const firebaseConfigured = Boolean(config.apiKey && config.projectId && config.appId);

export type SyncStatus = "local" | "connecting" | "syncing" | "synced" | "offline" | "error";

type Sdk = { app: FirebaseApp; auth: Auth; db: Firestore };
type Ctx = Sdk & { uid: string };
let sdkPromise: Promise<Sdk> | null = null;

/** Initializes the Firebase SDK exactly once per app run. */
function sdk(): Promise<Sdk> {
  sdkPromise ??= (async () => {
    const [{ initializeApp }, authMod, fsMod] = await Promise.all([
      import("firebase/app"),
      import("firebase/auth"),
      import("firebase/firestore"),
    ]);
    const app = initializeApp(config);

    // initializeAuth (not getAuth) avoids loading the popup/redirect iframe,
    // which does not work from the tauri:// origin and isn't needed here.
    const auth = authMod.initializeAuth(app, {
      persistence: [authMod.indexedDBLocalPersistence, authMod.browserLocalPersistence],
    });

    let db: Firestore;
    try {
      // Queues writes on disk while offline and flushes them when back online.
      db = fsMod.initializeFirestore(app, { localCache: fsMod.persistentLocalCache() });
    } catch {
      db = fsMod.initializeFirestore(app, { localCache: fsMod.memoryLocalCache() });
    }
    return { app, auth, db };
  })();
  return sdkPromise;
}

/** SDK plus a signed-in anonymous user; sign-in is retried on each call until it succeeds. */
async function ctx(): Promise<Ctx> {
  const s = await sdk();
  await s.auth.authStateReady();
  let user = s.auth.currentUser;
  if (!user) {
    const { signInAnonymously } = await import("firebase/auth");
    user = (await signInAnonymously(s.auth)).user;
  }
  return { ...s, uid: user.uid };
}

const twitchLogin = (name: string) => name.trim().toLowerCase();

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
function playerDoc(data: AppData, uid: string) {
  const byId = new Map(data.games.map((g) => [g.id, g]));
  const open = data.games.filter((g) => g.completedAt === null);
  const done = data.games.filter((g) => g.completedAt !== null);
  return {
    uid,
    twitchUsername: data.twitchUsername,
    twitchLogin: twitchLogin(data.twitchUsername),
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

/** Pushes the full private state and the public player snapshot. */
export async function pushState(data: AppData): Promise<void> {
  const { db, uid } = await ctx();
  const { doc, setDoc, serverTimestamp } = await import("firebase/firestore");
  await Promise.all([
    setDoc(doc(db, "users", uid), { state: data, updatedAt: serverTimestamp() }),
    setDoc(doc(db, "players", uid), { ...playerDoc(data, uid), updatedAt: serverTimestamp() }),
  ]);
}

/** Records a finished game in the player's own completions collection. */
export async function pushCompletion(data: AppData, game: Game): Promise<void> {
  if (game.completedAt === null) return;
  const { db, uid } = await ctx();
  const { doc, setDoc, serverTimestamp, Timestamp } = await import("firebase/firestore");
  await setDoc(doc(db, "players", uid, "completions", game.id), {
    uid,
    gameId: game.id,
    title: game.title,
    category: game.category,
    twitchUsername: data.twitchUsername,
    twitchLogin: twitchLogin(data.twitchUsername),
    goal: goalSummary(game),
    addedAt: Timestamp.fromMillis(game.addedAt),
    completedAt: Timestamp.fromMillis(game.completedAt),
    recordedAt: serverTimestamp(),
  });
}
