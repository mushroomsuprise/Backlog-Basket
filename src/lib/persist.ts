import type { AppData } from "./types";

/**
 * Local persistence. Inside Tauri the data lives in a JSON file in the OS
 * app-data directory (tauri-plugin-store). In a plain browser (vite dev) it
 * falls back to localStorage so the UI can be developed without the shell.
 */

const FILE = "backlog-basket.json";
const KEY = "data";

export const inTauri = (): boolean =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

type Backend = {
  read(): Promise<AppData | null>;
  write(data: AppData): Promise<void>;
};

let backend: Backend | null = null;

async function getBackend(): Promise<Backend> {
  if (backend) return backend;
  if (inTauri()) {
    const { load } = await import("@tauri-apps/plugin-store");
    const store = await load(FILE, { autoSave: false, defaults: {} });
    backend = {
      read: async () => (await store.get<AppData>(KEY)) ?? null,
      write: async (data) => {
        await store.set(KEY, data);
        await store.save();
      },
    };
  } else {
    backend = {
      read: async () => {
        try {
          const raw = localStorage.getItem(`bb:${KEY}`);
          return raw ? (JSON.parse(raw) as AppData) : null;
        } catch {
          return null;
        }
      },
      write: async (data) => {
        try {
          localStorage.setItem(`bb:${KEY}`, JSON.stringify(data));
        } catch {
          /* storage unavailable; keep running in memory */
        }
      },
    };
  }
  return backend;
}

export async function readData(): Promise<AppData | null> {
  return (await getBackend()).read();
}

export async function writeData(data: AppData): Promise<void> {
  return (await getBackend()).write(data);
}
