import type { AppData } from "./types";

/**
 * Local persistence: the app's database of record. Inside Tauri the data lives
 * in a JSON file in the OS app-data directory (tauri-plugin-store). In a plain
 * browser (vite dev) it falls back to localStorage so the UI can be developed
 * without the shell. Nothing here depends on the network; 4-8Live only
 * receives a public copy of current games and completions (see sync.ts).
 */

const FILE = "backlog-basket.json";
const DATA_KEY = "data";
const ACCOUNT_KEY = "account";
const PENDING_DELETES_KEY = "pendingDeletes";
const PREFS_KEY = "prefs";

export const inTauri = (): boolean =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

type Backend = {
  read<T>(key: string): Promise<T | null>;
  write(key: string, value: unknown): Promise<void>;
};

let backend: Promise<Backend> | null = null;

function getBackend(): Promise<Backend> {
  backend ??= (async (): Promise<Backend> => {
    if (inTauri()) {
      const { load } = await import("@tauri-apps/plugin-store");
      const store = await load(FILE, { autoSave: false, defaults: {} });
      return {
        read: async <T>(key: string) => (await store.get<T>(key)) ?? null,
        write: async (key, value) => {
          await store.set(key, value);
          await store.save();
        },
      };
    }
    return {
      read: async <T>(key: string) => {
        try {
          const raw = localStorage.getItem(`bb:${key}`);
          return raw ? (JSON.parse(raw) as T) : null;
        } catch {
          return null;
        }
      },
      write: async (key, value) => {
        try {
          localStorage.setItem(`bb:${key}`, JSON.stringify(value));
        } catch {
          /* storage unavailable; keep running in memory */
        }
      },
    };
  })();
  return backend;
}

export async function readData(): Promise<AppData | null> {
  return (await getBackend()).read<AppData>(DATA_KEY);
}

export async function writeData(data: AppData): Promise<void> {
  return (await getBackend()).write(DATA_KEY, data);
}

/** This install's 4-8Live identity: a random user id and the secret that proves it to the Worker. */
export type Account = { uid: string; secret: string };

export async function readAccount(): Promise<Account | null> {
  return (await getBackend()).read<Account>(ACCOUNT_KEY);
}

export async function writeAccount(account: Account | null): Promise<void> {
  return (await getBackend()).write(ACCOUNT_KEY, account);
}

/** Disconnected identities whose data still has to be deleted from 4-8Live. */
export async function readPendingDeletes(): Promise<Account[]> {
  const saved = await (await getBackend()).read<Account[]>(PENDING_DELETES_KEY);
  return Array.isArray(saved) ? saved : [];
}

export async function writePendingDeletes(accounts: Account[]): Promise<void> {
  return (await getBackend()).write(PENDING_DELETES_KEY, accounts);
}

/** Per-device preferences. Kept out of AppData so they don't sync to other computers. */
export type Prefs = {
  /** Keep the panel above other windows. */
  alwaysOnTop: boolean;
  /** Show the panel on every desktop/Space, including other apps' full-screen Spaces (macOS/Linux). */
  allWorkspaces: boolean;
  /** Global keyboard shortcut per game id (Tauri accelerator, e.g. "Control+Shift+Digit1"). */
  shortcuts: Record<string, string>;
  /** When a game is completed, fill its slot with a random game from the basket. */
  autoPick: boolean;
  /** Share current games and completions with 4-8Live. Off by default: the app runs offline. */
  liveConnected: boolean;
};

export const defaultPrefs = (): Prefs => ({
  alwaysOnTop: false,
  allWorkspaces: false,
  shortcuts: {},
  autoPick: false,
  liveConnected: false,
});

export async function readPrefs(): Promise<Prefs> {
  const saved = await (await getBackend()).read<Partial<Prefs>>(PREFS_KEY);
  const prefs = { ...defaultPrefs(), ...(saved ?? {}) };
  prefs.autoPick = prefs.autoPick === true;
  prefs.liveConnected = prefs.liveConnected === true;
  const sc = prefs.shortcuts;
  prefs.shortcuts =
    sc && typeof sc === "object" && !Array.isArray(sc)
      ? Object.fromEntries(Object.entries(sc).filter(([, v]) => typeof v === "string" && v.length > 0))
      : {};
  return prefs;
}

export async function writePrefs(prefs: Prefs): Promise<void> {
  return (await getBackend()).write(PREFS_KEY, prefs);
}
