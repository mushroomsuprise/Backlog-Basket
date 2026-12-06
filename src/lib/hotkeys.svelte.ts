import { inTauri } from "./persist";

/**
 * Keeps the OS-level global shortcuts in step with the app. Call
 * applyHotkeys() with the wanted accelerator → game id map whenever it might
 * have changed; registrations are diffed and applied one batch at a time.
 */

class HotkeyState {
  /** True while a shortcut recorder is listening, so pressing an existing combo doesn't fire it. */
  paused = $state(false);
  /** Registration failures by accelerator (usually: another app already owns that combo). */
  errors = $state<Record<string, string>>({});
}

export const hotkeys = new HotkeyState();

let targets = new Map<string, string>();
const registered = new Set<string>();
let onTrigger: (gameId: string) => void = () => {};
let chain: Promise<void> = Promise.resolve();
let cleared = false;

export function setHotkeyHandler(fn: (gameId: string) => void): void {
  onTrigger = fn;
}

export function applyHotkeys(wanted: Map<string, string>): void {
  targets = new Map(wanted);
  chain = chain.then(reconcile).catch((e) => console.error("Shortcut update failed", e));
}

async function reconcile(): Promise<void> {
  if (!inTauri()) return;
  const gs = await import("@tauri-apps/plugin-global-shortcut");

  // Registrations live in the Rust process and survive a webview reload (or a
  // dev hot reload), so start from a clean slate once per page load.
  if (!cleared) {
    await gs.unregisterAll().catch(() => {});
    cleared = true;
  }

  const want = hotkeys.paused ? new Set<string>() : new Set(targets.keys());

  for (const accel of [...registered]) {
    if (want.has(accel)) continue;
    await gs.unregister(accel).catch(() => {});
    registered.delete(accel);
  }

  for (const accel of want) {
    if (registered.has(accel)) continue;
    try {
      await gs.register(accel, (e) => {
        if (e.state !== "Pressed") return; // ignore key-up
        const gameId = targets.get(accel);
        if (gameId) onTrigger(gameId);
      });
      registered.add(accel);
      delete hotkeys.errors[accel];
    } catch (e) {
      hotkeys.errors[accel] =
        "Couldn't register this shortcut. Another app may already use it. Try a different combo.";
      console.error(`register(${accel}) failed`, e);
    }
  }

  // Forget errors for shortcuts that are no longer wanted (unless just paused).
  if (!hotkeys.paused) {
    for (const accel of Object.keys(hotkeys.errors)) if (!targets.has(accel)) delete hotkeys.errors[accel];
  }
}
