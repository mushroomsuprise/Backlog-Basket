export type Category = "low" | "high";
export type GoalKind = "steps" | "counter";

export interface Step {
  id: string;
  title: string;
  /** Epoch ms when ticked off, or null if still to do. */
  doneAt: number | null;
}

export interface Goal {
  title: string;
  kind: GoalKind;
  /** Used when kind === "steps". */
  steps: Step[];
  /** Used when kind === "counter". */
  current: number;
  target: number;
  unit: string;
}

export interface Game {
  id: string;
  title: string;
  category: Category;
  addedAt: number;
  goal: Goal | null;
  /** Epoch ms when marked complete, or null while still in the basket. */
  completedAt: number | null;
}

export interface AppData {
  version: 1;
  setupComplete: boolean;
  twitchUsername: string;
  games: Game[];
  /** Exactly SLOT_COUNT entries: a game id, or null for an empty slot. */
  active: (string | null)[];
  /** Ids of completed games whose cloud completion record is not yet confirmed. */
  outbox: string[];
  /** The user confirmed they saved their recovery code (hides the reminder). */
  codeSaved: boolean;
}

export const SLOT_COUNT = 3;
export const MAX_PER_CATEGORY = 2;

export const CATEGORY_LABEL: Record<Category, string> = {
  low: "Low",
  high: "High",
};

export function emptyData(): AppData {
  return {
    version: 1,
    setupComplete: false,
    twitchUsername: "",
    games: [],
    active: Array(SLOT_COUNT).fill(null),
    outbox: [],
    codeSaved: false,
  };
}
