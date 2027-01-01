import {
  advanceGoal,
  blockReason,
  goalProgress,
  isValidTwitch,
  newId,
  randomItem,
  undoGoal,
  withinLastWeek,
} from "./logic";
import { saveBackup, type Backup } from "./backup";
import { defaultPrefs, readData, readPrefs, writeData, writePrefs, type Prefs } from "./persist";
import {
  adoptAccount,
  deletePending,
  hasPendingDeletes,
  pushReport,
  retireAccount,
  savedAccount,
  syncConfigured,
  type SyncStatus,
} from "./sync";
import { applyWindowPrefs } from "./window";
import { emptyData, SLOT_COUNT, type AppData, type Category, type Game, type Goal } from "./types";

const SYNC_DELAY_MS = 1200;

/** Fills in fields added after a user's data was first saved. */
function normalize(raw: Partial<AppData> | null): AppData {
  const base = emptyData();
  if (!raw) return base;
  const data: AppData = { ...base, ...raw, version: 1 };
  // Left over from cloud-backup versions; no longer used.
  delete (data as Partial<AppData> & { codeSaved?: unknown }).codeSaved;
  data.games = Array.isArray(raw.games) ? raw.games : [];
  // Sorting only happens during setup; a finished setup never keeps the flag.
  if (data.setupComplete) for (const g of data.games) delete g.unsorted;
  data.outbox = Array.isArray(raw.outbox) ? raw.outbox : [];
  data.removed = Array.isArray(raw.removed) ? raw.removed : [];
  const active = Array.isArray(raw.active) ? raw.active.slice(0, SLOT_COUNT) : [];
  while (active.length < SLOT_COUNT) active.push(null);
  const ids = new Set(data.games.map((g) => g.id));
  data.active = active.map((id) => (id && ids.has(id) ? id : null));
  return data;
}

class AppStore {
  data = $state<AppData>(emptyData());
  loaded = $state(false);
  /** Per-device window preferences (not synced). */
  prefs = $state<Prefs>(defaultPrefs());
  /** 4-8Live upload state; "off" while not connected (the default). */
  syncStatus = $state<SyncStatus>("off");
  syncError = $state<string | null>(null);
  /** Bumped when a global shortcut advances a goal, so that card can flash. */
  pulse = $state<{ gameId: string; n: number } | null>(null);
  /** Slot that was just emptied by completing a game, for the celebration card. */
  /** `autoPicked` is the id of the game the auto-pick setting put in that slot, if any. */
  lastCompleted = $state<{ slot: number; gameId: string; title: string; autoPicked?: string } | null>(null);

  #syncTimer: ReturnType<typeof setTimeout> | null = null;
  #syncing = false;
  #syncAgain = false;
  /** Settles once a disconnect has queued the old identity for deletion. */
  #retiring: Promise<void> = Promise.resolve();
  /** Uploaded data still has to be deleted from 4-8Live. */
  #deletePending = false;

  /* ---------- derived ---------- */

  /** Uploading to 4-8Live is turned on (and the app has an API address). */
  get liveConnected(): boolean {
    return syncConfigured && this.prefs.liveConnected;
  }

  get games(): Game[] {
    return this.data.games;
  }
  get openGames(): Game[] {
    return this.data.games.filter((g) => g.completedAt === null);
  }
  get completedGames(): Game[] {
    return this.data.games
      .filter((g) => g.completedAt !== null)
      .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));
  }
  get slots(): (Game | null)[] {
    return this.data.active.map((id) => (id ? (this.byId(id) ?? null) : null));
  }
  get activeGames(): Game[] {
    return this.slots.filter((g): g is Game => g !== null);
  }
  get stats() {
    const open = this.openGames;
    const done = this.completedGames;
    const progresses = this.activeGames.map((g) => goalProgress(g.goal)).filter((p) => p !== null);
    return {
      inBasket: open.length,
      low: open.filter((g) => g.category === "low").length,
      high: open.filter((g) => g.category === "high").length,
      completed: done.length,
      completedThisWeek: done.filter((g) => withinLastWeek(g.completedAt)).length,
      avgProgress: progresses.length
        ? Math.round(progresses.reduce((sum, p) => sum + p.percent, 0) / progresses.length)
        : 0,
      withGoals: progresses.length,
    };
  }

  byId(id: string): Game | undefined {
    return this.data.games.find((g) => g.id === id);
  }
  isActive(id: string): boolean {
    return this.data.active.includes(id);
  }

  /** Games that may go into `slot` without breaking the max-per-category rule. */
  candidatesFor(slot: number): Game[] {
    const others = this.slots.filter((g, i): g is Game => g !== null && i !== slot);
    return this.openGames.filter((g) => !this.isActive(g.id) && blockReason(others, g) === null);
  }

  /* ---------- lifecycle ---------- */

  async load(): Promise<void> {
    const [data, prefs, deletePending] = await Promise.all([readData(), readPrefs(), hasPendingDeletes()]);
    this.data = normalize(data);
    this.prefs = prefs;
    this.#deletePending = deletePending;
    this.requireTwitchForLive();
    this.loaded = true;
    window.addEventListener("online", () => {
      this.scheduleSync(0);
    });
    window.addEventListener("offline", () => {
      if (this.liveConnected) this.syncStatus = "no-network";
    });
    if (this.liveConnected) this.syncStatus = "connecting";
    if (this.#deletePending || this.data.setupComplete) this.scheduleSync(0);
  }

  /** 4-8Live lists players by Twitch name, so connecting needs one. Nothing else in the app does. */
  get hasTwitch(): boolean {
    return isValidTwitch(this.data.twitchUsername);
  }

  /**
   * Turns the connection off if the saved data has no usable Twitch name (reset,
   * or an imported backup). Unlike setLiveConnected(false) this only stops the
   * uploads: the user didn't ask to delete anything, so the 4-8Live data and
   * identity stay.
   */
  private requireTwitchForLive(): void {
    if (!this.prefs.liveConnected || this.hasTwitch) return;
    this.prefs.liveConnected = false;
    this.savePrefs();
    this.syncError = null;
    this.syncStatus = this.#deletePending ? "deleting" : "off";
    this.scheduleSync(0); // only does anything if an earlier delete is still pending
  }

  /** Saves the Twitch name and connects to 4-8Live under it. */
  connectLive(twitchUsername: string): void {
    this.setTwitchUsername(twitchUsername);
    this.setLiveConnected(true);
  }

  /**
   * Turns the 4-8Live upload on or off. Turning it off also deletes everything
   * 4-8Live stores for this install. The basket itself always stays local.
   * Turning it on does nothing without a Twitch name; use connectLive then.
   */
  setLiveConnected(on: boolean): void {
    if (!syncConfigured || on === this.prefs.liveConnected || (on && !this.hasTwitch)) return;
    this.prefs.liveConnected = on;
    this.savePrefs();
    this.syncError = null;
    if (this.#syncTimer) clearTimeout(this.#syncTimer);
    this.#syncTimer = null;
    if (on) {
      this.syncStatus = "connecting";
      if (this.data.setupComplete) this.scheduleSync(0);
    } else {
      // Completions that never got uploaded must not appear after a later reconnect.
      this.data.outbox = [];
      this.data.removed = []; // the whole 4-8Live record is deleted anyway
      void writeData($state.snapshot(this.data) as AppData);
      this.#deletePending = true;
      this.syncStatus = "deleting";
      this.#retiring = this.#retiring.then(retireAccount);
      this.scheduleSync(0);
    }
  }

  setPref<K extends "alwaysOnTop" | "allWorkspaces" | "autoPick">(key: K, value: Prefs[K]): void {
    this.prefs[key] = value;
    const saved = this.savePrefs();
    if (key !== "autoPick") void applyWindowPrefs(saved);
  }

  private savePrefs(): Prefs {
    const snapshot = $state.snapshot(this.prefs) as Prefs;
    void writePrefs(snapshot);
    return snapshot;
  }

  /* ---------- global shortcuts ---------- */

  shortcutFor(gameId: string): string | null {
    return this.prefs.shortcuts[gameId] ?? null;
  }

  /** Accelerator → game id for the shortcuts that should be live: active games that have a goal. */
  get hotkeyTargets(): Map<string, string> {
    const map = new Map<string, string>();
    for (const g of this.activeGames) {
      const accel = this.prefs.shortcuts[g.id];
      if (accel && g.goal) map.set(accel, g.id);
    }
    return map;
  }

  /** Why `accel` can't be given to `gameId`, or null. Only another *active* game blocks it. */
  shortcutConflict(gameId: string, accel: string): string | null {
    for (const [otherId, a] of Object.entries(this.prefs.shortcuts)) {
      if (a !== accel || otherId === gameId) continue;
      const other = this.byId(otherId);
      if (other && this.isActive(otherId)) return `Already used for ${other.title}.`;
    }
    return null;
  }

  /** Sets or clears a game's shortcut. An inactive game holding the same combo gives it up. */
  setShortcut(gameId: string, accel: string | null): string | null {
    if (accel) {
      const conflict = this.shortcutConflict(gameId, accel);
      if (conflict) return conflict;
      for (const [otherId, a] of Object.entries(this.prefs.shortcuts)) {
        if (a === accel && otherId !== gameId) delete this.prefs.shortcuts[otherId];
      }
      this.prefs.shortcuts[gameId] = accel;
    } else {
      delete this.prefs.shortcuts[gameId];
    }
    this.savePrefs();
    return null;
  }

  private dropShortcut(gameId: string): void {
    if (gameId in this.prefs.shortcuts) {
      delete this.prefs.shortcuts[gameId];
      this.savePrefs();
    }
  }

  /** Called by a global shortcut: advance the goal if the game is active and not finished. */
  advanceFromHotkey(gameId: string): void {
    const game = this.byId(gameId);
    if (!game?.goal || !this.isActive(gameId) || goalProgress(game.goal)?.percent === 100) return;
    this.advance(gameId);
    this.pulse = { gameId, n: (this.pulse?.n ?? 0) + 1 };
  }

  /** Persist locally right away, then upload to 4-8Live shortly after (when connected). */
  private commit(): void {
    void writeData($state.snapshot(this.data) as AppData);
    if (this.data.setupComplete) this.scheduleSync();
  }

  private scheduleSync(delay = SYNC_DELAY_MS): void {
    if (!this.liveConnected && !this.#deletePending) return;
    if (this.#syncTimer) clearTimeout(this.#syncTimer);
    this.#syncTimer = setTimeout(() => void this.sync(), delay);
  }

  /** Finishes any pending 4-8Live delete, then uploads (when connected). One run at a time. */
  private async sync(): Promise<void> {
    if (this.#syncing) {
      this.#syncAgain = true;
      return;
    }
    if (!this.liveConnected && !this.#deletePending) return;
    this.#syncing = true;
    try {
      await this.refreshDeletePending();
      if (!navigator.onLine) {
        this.syncStatus = this.liveConnected ? "no-network" : this.#deletePending ? "delete-waiting" : "off";
        this.syncError = null;
        return;
      }
      if (this.#deletePending) {
        if (!this.liveConnected) this.syncStatus = "deleting";
        await deletePending();
        await this.refreshDeletePending();
      }
      if (this.liveConnected && this.data.setupComplete) await this.upload();
      if (!this.liveConnected) this.syncStatus = this.#deletePending || this.#syncAgain ? "deleting" : "off";
      this.syncError = null;
    } catch (e) {
      console.error("4-8Live sync failed", e);
      this.syncError = e instanceof Error ? e.message : String(e);
      if (this.liveConnected) this.syncStatus = navigator.onLine ? "error" : "no-network";
      else this.syncStatus = this.#deletePending ? "delete-waiting" : "off";
      // Back off and retry; local data (and the delete queue) is already safe on disk.
      this.scheduleSync(30_000);
    } finally {
      this.#syncing = false;
      if (this.#syncAgain) {
        this.#syncAgain = false;
        this.scheduleSync(0);
      }
    }
  }

  /** Re-reads the delete queue, waiting for any disconnect that is still adding to it. */
  private async refreshDeletePending(): Promise<void> {
    let seen: Promise<void>;
    let pending: boolean;
    do {
      seen = this.#retiring;
      await seen;
      pending = await hasPendingDeletes();
    } while (seen !== this.#retiring);
    this.#deletePending = pending;
  }

  private async upload(): Promise<void> {
    this.syncStatus = "syncing";
    const handled = await pushReport($state.snapshot(this.data) as AppData);
    if (handled.outbox.length || handled.removed.length) {
      this.data.outbox = this.data.outbox.filter((x) => !handled.outbox.includes(x));
      this.data.removed = this.data.removed.filter((x) => !handled.removed.includes(x));
      void writeData($state.snapshot(this.data) as AppData);
      if (this.data.outbox.length || this.data.removed.length) this.#syncAgain = true;
    }
    if (this.liveConnected) this.syncStatus = "synced";
  }

  /* ---------- backup files ---------- */

  /** Saves the basket to a file the user picks. Returns false if they cancelled. */
  async exportBackup(): Promise<boolean> {
    return saveBackup($state.snapshot(this.data) as AppData, await savedAccount());
  }

  /** Replaces this install's basket with a backup (see backup.ts for reading the file). */
  async importBackup(backup: Backup): Promise<void> {
    if (backup.account) await adoptAccount(backup.account);
    if (this.#syncTimer) clearTimeout(this.#syncTimer);
    this.data = normalize(backup.data);
    this.lastCompleted = null;
    this.syncError = null;
    this.requireTwitchForLive();
    this.commit();
  }

  /**
   * "Start from scratch": erases the basket, goals, history and Twitch name on
   * this computer, disconnects 4-8Live and sends the app back to setup. Window
   * settings stay, and so does the 4-8Live identity, so reconnecting later
   * updates the same player instead of making a new one.
   */
  resetAll(): void {
    if (this.#syncTimer) clearTimeout(this.#syncTimer);
    this.#syncTimer = null;
    this.data = { ...emptyData(), removed: this.data.removed };
    this.prefs.shortcuts = {};
    this.savePrefs();
    this.lastCompleted = null;
    this.pulse = null;
    this.syncError = null;
    this.requireTwitchForLive();
    this.commit();
  }

  /* ---------- basket ---------- */

  /**
   * Returns an error message, or null when the game was added. A null category
   * adds it unsorted, for setup's sorting step.
   */
  addGame(title: string, category: Category | null): string | null {
    const t = title.trim().replace(/\s+/g, " ");
    if (!t) return "Enter a game name.";
    if (t.length > 120) return "That name is too long.";
    const dupe = this.openGames.find((g) => g.title.toLowerCase() === t.toLowerCase());
    if (dupe) return `"${dupe.title}" is already in your basket.`;
    const game: Game = {
      id: newId(),
      title: t,
      category: category ?? "low",
      addedAt: Date.now(),
      goal: null,
      completedAt: null,
    };
    if (category === null) game.unsorted = true;
    this.data.games.push(game);
    this.commit();
    return null;
  }

  /** Games added during setup that still need a low/high answer, oldest first. */
  get unsortedGames(): Game[] {
    return this.openGames.filter((g) => g.unsorted);
  }

  /** Files a game as low or high commitment (setup's sorting step, or moving it afterwards). */
  sortGame(id: string, category: Category): void {
    const game = this.byId(id);
    if (!game) return;
    game.category = category;
    delete game.unsorted;
    this.commit();
  }

  /** Puts games back in the sorting queue (undo, or "sort again"). */
  unsortGames(ids: string[]): void {
    for (const id of ids) {
      const game = this.byId(id);
      if (game) game.unsorted = true;
    }
    this.commit();
  }

  /**
   * Removes a game whatever its state: waiting, active (its slot is left empty)
   * or finished (its completion also comes off 4-8Live).
   */
  removeGame(id: string): void {
    // Even if it's still in the outbox: an upload in progress may already include it.
    if (this.liveConnected && this.byId(id)?.completedAt != null) this.data.removed.push(id);
    this.data.active = this.data.active.map((x) => (x === id ? null : x));
    if (this.lastCompleted?.gameId === id) this.lastCompleted = null;
    this.data.games = this.data.games.filter((g) => g.id !== id);
    this.data.outbox = this.data.outbox.filter((x) => x !== id);
    this.dropShortcut(id);
    this.commit();
  }

  /* ---------- setup ---------- */

  finishSetup(pickedIds: string[]): void {
    this.data.active = Array.from({ length: SLOT_COUNT }, (_, i) => pickedIds[i] ?? null);
    this.data.setupComplete = true;
    this.commit();
  }

  setTwitchUsername(name: string): void {
    this.data.twitchUsername = name;
    this.commit();
  }

  /* ---------- goals ---------- */

  saveGoal(gameId: string, goal: Goal | null): void {
    const game = this.byId(gameId);
    if (!game) return;
    game.goal = goal;
    this.commit();
  }

  advance(gameId: string): void {
    const game = this.byId(gameId);
    if (!game?.goal) return;
    advanceGoal(game.goal);
    this.commit();
  }

  undo(gameId: string): void {
    const game = this.byId(gameId);
    if (!game?.goal) return;
    undoGoal(game.goal);
    this.commit();
  }

  /* ---------- slots ---------- */

  putInSlot(slot: number, gameId: string): void {
    if (!this.candidatesFor(slot).some((g) => g.id === gameId)) return;
    this.data.active[slot] = gameId;
    if (this.lastCompleted?.slot === slot) this.lastCompleted = null;
    this.commit();
  }

  complete(slot: number): void {
    const game = this.slots[slot];
    if (!game) return;
    game.completedAt = Date.now();
    this.data.active[slot] = null;
    // Only games finished while connected are announced on 4-8Live.
    if (this.liveConnected && !this.data.outbox.includes(game.id)) this.data.outbox.push(game.id);
    this.lastCompleted = { slot, gameId: game.id, title: game.title };
    this.dropShortcut(game.id);
    if (this.prefs.autoPick) {
      // candidatesFor applies the max-per-category rule, so the pick always fits.
      const next = randomItem(this.candidatesFor(slot));
      if (next) {
        this.data.active[slot] = next.id;
        this.lastCompleted.autoPicked = next.id;
      }
    }
    this.commit();
  }

  dismissCompleted(): void {
    this.lastCompleted = null;
  }
}

export const app = new AppStore();
