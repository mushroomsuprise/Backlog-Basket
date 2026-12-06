/**
 * Keyboard-shortcut helpers. Shortcuts are stored as Tauri accelerator strings
 * built from KeyboardEvent.code, e.g. "Control+Shift+Digit1" or "F13". Using
 * physical key codes keeps them working regardless of keyboard layout.
 */

export const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);
const isWindows = typeof navigator !== "undefined" && /Win/i.test(navigator.platform || navigator.userAgent);

const MODIFIER_CODES = /^(Shift|Control|Alt|Meta|OS)(Left|Right)?$/;

// Keys the global-hotkey parser understands (W3C KeyboardEvent.code names).
const KEY_RE =
  /^(Key[A-Z]|Digit[0-9]|Numpad([0-9]|Add|Subtract|Multiply|Divide|Decimal|Enter|Equal)|F([1-9]|1[0-9]|2[0-4])|Arrow(Up|Down|Left|Right)|Space|Enter|Tab|Backquote|Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Comma|Period|Slash|Home|End|PageUp|PageDown|Insert|Delete|Pause|PrintScreen|ScrollLock|Media(PlayPause|Stop|TrackNext|TrackPrevious)|AudioVolume(Up|Down|Mute))$/;

// Keys that are fine on their own: they don't type text (F13+ are common on stream decks).
const STANDALONE_RE = /^(F([1-9]|1[0-9]|2[0-4])|Media.*|AudioVolume.*|Pause|ScrollLock|PrintScreen)$/;

export type Captured = { accel: string } | { error: string } | null;

/**
 * Turns a keydown into an accelerator. Returns null while only modifiers are
 * held (keep listening), or an error for combos that can't or shouldn't be used.
 */
export function accelFromEvent(e: KeyboardEvent): Captured {
  if (MODIFIER_CODES.test(e.code)) return null;
  if (!KEY_RE.test(e.code)) return { error: "That key can't be used for a shortcut." };
  const mods: string[] = [];
  if (e.ctrlKey) mods.push("Control");
  if (e.altKey) mods.push("Alt");
  if (e.shiftKey) mods.push("Shift");
  if (e.metaKey) mods.push("Super");
  const strong = e.ctrlKey || e.altKey || e.metaKey;
  if (!strong && !STANDALONE_RE.test(e.code)) {
    return {
      error: `Add ${isMac ? "⌃, ⌥ or ⌘" : "Ctrl or Alt"} so the shortcut doesn't fire while you type.`,
    };
  }
  return { accel: [...mods, e.code].join("+") };
}

const MOD_LABEL: Record<string, string> = isMac
  ? { Control: "⌃", Alt: "⌥", Shift: "⇧", Super: "⌘" }
  : { Control: "Ctrl", Alt: "Alt", Shift: "Shift", Super: isWindows ? "Win" : "Super" };

function keyLabel(code: string): string {
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  if (code.startsWith("Numpad")) return `Num ${code.slice(6).replace("Add", "+").replace("Subtract", "−").replace("Multiply", "×").replace("Divide", "÷").replace("Decimal", ".")}`;
  const map: Record<string, string> = {
    ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→",
    Backquote: "`", Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]",
    Backslash: "\\", Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Slash: "/",
    PageUp: "PgUp", PageDown: "PgDn", MediaPlayPause: "Play/Pause", MediaTrackNext: "Next track",
    MediaTrackPrevious: "Prev track", MediaStop: "Stop", AudioVolumeUp: "Vol +",
    AudioVolumeDown: "Vol −", AudioVolumeMute: "Mute", PrintScreen: "PrtSc", ScrollLock: "ScrLk",
  };
  return map[code] ?? code;
}

/** Display parts for an accelerator, e.g. ["⌃", "⇧", "1"] or ["Ctrl", "Shift", "1"]. */
export function accelParts(accel: string): string[] {
  return accel.split("+").map((p) => MOD_LABEL[p] ?? keyLabel(p));
}

export function formatAccel(accel: string): string {
  return accelParts(accel).join(isMac ? "" : "+");
}
