import { inTauri, type Account } from "./persist";
import { isAccount } from "./sync";
import type { AppData, Game } from "./types";

/**
 * Backup files: the whole basket as JSON, for moving it to another computer or
 * keeping a copy. Inside Tauri they go through the native save/open dialogs
 * (paths picked there are the only ones the fs plugin may touch); in a plain
 * browser they download / upload through the page.
 *
 * The file also carries this install's 4-8Live identity when there is one, so
 * importing it on a new computer keeps the same player instead of making a
 * second one.
 */

const KIND = "backlog-basket-backup";
const FILTERS = [{ name: "Backlog Basket backup", extensions: ["json"] }];
const MAX_FILE_CHARS = 5 * 1024 * 1024;

export type Backup = {
  data: AppData;
  account: Account | null;
  exportedAt: number | null;
};

type BackupFile = {
  kind: typeof KIND;
  version: 1;
  exportedAt: number;
  data: AppData;
  account?: Account;
};

function fileName(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `backlog-basket-backup-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
}

/** Saves a backup file. Returns false if the user cancelled the dialog. */
export async function saveBackup(data: AppData, account: Account | null): Promise<boolean> {
  const now = new Date();
  const file: BackupFile = { kind: KIND, version: 1, exportedAt: now.getTime(), data };
  if (account) file.account = account;
  const text = JSON.stringify(file, null, 2);

  if (inTauri()) {
    const { save } = await import("@tauri-apps/plugin-dialog");
    const path = await save({ defaultPath: fileName(now), filters: FILTERS });
    if (!path) return false;
    const { writeTextFile } = await import("@tauri-apps/plugin-fs");
    await writeTextFile(path, text);
    return true;
  }

  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName(now);
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

/** Asks for a backup file and reads it. Returns null if the user cancelled. */
export async function pickBackup(): Promise<Backup | null> {
  const text = await pickText();
  return text === null ? null : parseBackup(text);
}

async function pickText(): Promise<string | null> {
  if (inTauri()) {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const path = await open({ multiple: false, directory: false, filters: FILTERS });
    if (typeof path !== "string") return null;
    const { readTextFile } = await import("@tauri-apps/plugin-fs");
    return readTextFile(path);
  }
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      file.text().then(resolve, () => resolve(null));
    });
    input.addEventListener("cancel", () => resolve(null));
    input.click();
  });
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function isGame(g: unknown): g is Game {
  return (
    isObj(g) &&
    typeof g.id === "string" &&
    g.id.length > 0 &&
    typeof g.title === "string" &&
    (g.category === "low" || g.category === "high") &&
    typeof g.addedAt === "number" &&
    (g.completedAt === null || typeof g.completedAt === "number")
  );
}

/** Validates a backup file's text. Throws with a readable message. */
export function parseBackup(text: string): Backup {
  const fail = (): never => {
    throw new Error("That file isn't a Backlog Basket backup.");
  };
  if (text.length > MAX_FILE_CHARS) fail();
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    fail();
  }
  if (!isObj(raw)) return fail();
  // A backup file wraps the data; a bare saved-data object is accepted too.
  const wrapped = raw.kind === KIND;
  const data = wrapped ? raw.data : raw;
  if (!isObj(data) || !Array.isArray(data.games) || !data.games.every(isGame)) return fail();
  return {
    data: data as unknown as AppData,
    account: wrapped && isAccount(raw.account) ? raw.account : null,
    exportedAt: wrapped && typeof raw.exportedAt === "number" ? raw.exportedAt : null,
  };
}
