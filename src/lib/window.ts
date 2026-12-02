import { inTauri } from "./persist";

export type Mode = "wizard" | "panel";

const SIZES: Record<Mode, { w: number; h: number; minW: number; minH: number }> = {
  wizard: { w: 700, h: 600, minW: 620, minH: 540 },
  panel: { w: 420, h: 760, minW: 380, minH: 520 },
};

/** Resizes the native window for the current mode and shows it (it starts hidden). */
export async function fitWindow(mode: Mode): Promise<void> {
  document.documentElement.dataset.mode = mode;
  if (!inTauri()) return;
  const { getCurrentWindow, LogicalSize } = await import("@tauri-apps/api/window");
  const win = getCurrentWindow();
  const s = SIZES[mode];
  try {
    await win.setMinSize(new LogicalSize(s.minW, s.minH));
    await win.setSize(new LogicalSize(s.w, s.h));
    await win.center();
    await win.setTitle(mode === "wizard" ? "Backlog Basket · Setup" : "Backlog Basket");
  } finally {
    await win.show();
  }
}
