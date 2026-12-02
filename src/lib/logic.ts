import {
  MAX_PER_CATEGORY,
  SLOT_COUNT,
  type Category,
  type Game,
  type Goal,
  type Step,
} from "./types";

export const newId = (): string => crypto.randomUUID();

/* ---------- Twitch ---------- */

const TWITCH_RE = /^[A-Za-z0-9_]{4,25}$/;

/** Accepts "name", "@name" or a pasted twitch.tv URL and returns the bare username. */
export function cleanTwitchInput(raw: string): string {
  let v = raw.trim();
  const url = v.match(/twitch\.tv\/([^/?#\s]+)/i);
  if (url) v = url[1];
  return v.replace(/^@/, "");
}

export const isValidTwitch = (name: string): boolean => TWITCH_RE.test(name);

/* ---------- Selection rules ---------- */

export type BlockReason = "full" | "category-limit" | null;

/**
 * Why `candidate` cannot join `selected`, or null if it can.
 * Rule: at most SLOT_COUNT games, and at most MAX_PER_CATEGORY from one category.
 */
export function blockReason(selected: Game[], candidate: Game): BlockReason {
  if (selected.some((g) => g.id === candidate.id)) return null;
  if (selected.length >= SLOT_COUNT) return "full";
  const same = selected.filter((g) => g.category === candidate.category).length;
  if (same >= MAX_PER_CATEGORY) return "category-limit";
  return null;
}

export const countCategory = (games: Game[], c: Category): number =>
  games.filter((g) => g.category === c).length;

/* ---------- Goal progress ---------- */

export interface Progress {
  done: number;
  total: number;
  percent: number;
}

export function goalProgress(goal: Goal | null): Progress | null {
  if (!goal) return null;
  if (goal.kind === "steps") {
    const total = goal.steps.length;
    const done = goal.steps.filter((s) => s.doneAt !== null).length;
    return { done, total, percent: total ? Math.round((done / total) * 100) : 0 };
  }
  const total = Math.max(1, goal.target);
  const done = Math.min(Math.max(0, goal.current), total);
  return { done, total, percent: Math.round((done / total) * 100) };
}

export const isGoalMet = (goal: Goal | null): boolean => goalProgress(goal)?.percent === 100;

export function nextStep(goal: Goal): Step | null {
  return goal.kind === "steps" ? (goal.steps.find((s) => s.doneAt === null) ?? null) : null;
}

/** Ticks the next step off, or adds 1 to a counter. Mutates and returns the goal. */
export function advanceGoal(goal: Goal, now = Date.now()): Goal {
  if (goal.kind === "steps") {
    const s = nextStep(goal);
    if (s) s.doneAt = now;
  } else if (goal.current < goal.target) {
    goal.current += 1;
  }
  return goal;
}

/** Un-ticks the most recently completed step, or subtracts 1 from a counter. */
export function undoGoal(goal: Goal): Goal {
  if (goal.kind === "steps") {
    let latest: Step | null = null;
    for (const s of goal.steps) {
      if (s.doneAt !== null && (!latest || s.doneAt >= (latest.doneAt ?? 0))) latest = s;
    }
    if (latest) latest.doneAt = null;
  } else if (goal.current > 0) {
    goal.current -= 1;
  }
  return goal;
}

export const canUndo = (goal: Goal | null): boolean =>
  !!goal && (goal.kind === "steps" ? goal.steps.some((s) => s.doneAt !== null) : goal.current > 0);

export function blankGoal(): Goal {
  return { title: "", kind: "steps", steps: [], current: 0, target: 10, unit: "" };
}

/** Short line shown in a goal card's footer. */
export function goalFootline(goal: Goal): { label: string; value: string } {
  if (goal.kind === "steps") {
    const s = nextStep(goal);
    return s ? { label: "Next:", value: s.title } : { label: "", value: "All steps done" };
  }
  const left = Math.max(0, goal.target - goal.current);
  const unit = goal.unit.trim();
  return left
    ? { label: "Counter ·", value: `${left}${unit ? " " + unit : ""} to go` }
    : { label: "", value: "Target reached" };
}

export function progressLabel(goal: Goal): string {
  const p = goalProgress(goal)!;
  return goal.kind === "steps" ? `${p.done} / ${p.total} steps` : `${p.done} / ${p.total}`;
}

/* ---------- Misc ---------- */

const WEEK = 7 * 24 * 60 * 60 * 1000;
export const withinLastWeek = (t: number | null, now = Date.now()): boolean =>
  t !== null && now - t < WEEK;

export function formatDate(t: number): string {
  return new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}
