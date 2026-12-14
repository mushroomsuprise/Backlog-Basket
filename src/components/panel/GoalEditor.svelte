<script lang="ts">
  import { untrack } from "svelte";
  import { blankGoal, newId } from "../../lib/logic";
  import { app } from "../../lib/store.svelte";
  import type { Game, Goal } from "../../lib/types";
  import Icon from "../Icon.svelte";
  import ShortcutRecorder from "../ShortcutRecorder.svelte";
  import Sheet from "./Sheet.svelte";

  let { game, onclose }: { game: Game; onclose: () => void } = $props();

  const DEFAULT_TITLE = "Finish the game";

  // Edit a detached copy; nothing changes until Save.
  let draft = $state<Goal>(untrack(() => (game.goal ? ($state.snapshot(game.goal) as Goal) : blankGoal())));
  let newStep = $state("");
  let stepInput = $state<HTMLInputElement>();
  // Per-device global shortcut; also only applied on Save.
  let shortcut = $state<string | null>(untrack(() => app.shortcutFor(game.id)));
  let dragIndex = $state<number | null>(null);
  let overIndex = $state<number | null>(null);

  const doneCount = $derived(draft.steps.filter((s) => s.doneAt !== null).length);
  const firstOpen = $derived(draft.steps.findIndex((s) => s.doneAt === null));
  const cleanSteps = $derived(draft.steps.filter((s) => s.title.trim()));
  const target = $derived(Math.floor(Number(draft.target)));
  // A checklist with no steps saves as one step named after the goal (e.g. "Finish the game").
  const goalTitle = $derived(draft.title.trim() || DEFAULT_TITLE);
  const canSave = $derived(draft.kind === "steps" || (Number.isFinite(target) && target >= 1));

  function addStep(e: SubmitEvent) {
    e.preventDefault();
    const t = newStep.trim();
    if (!t) return;
    draft.steps.push({ id: newId(), title: t.slice(0, 120), doneAt: null });
    newStep = "";
    stepInput?.focus();
  }

  function toggle(i: number) {
    const s = draft.steps[i];
    s.doneAt = s.doneAt === null ? Date.now() : null;
  }

  function drop(to: number) {
    if (dragIndex === null || dragIndex === to) return;
    const [moved] = draft.steps.splice(dragIndex, 1);
    draft.steps.splice(to, 0, moved);
    dragIndex = overIndex = null;
  }

  function finalSteps(): Goal["steps"] {
    const steps = cleanSteps.map((st) => ({ ...st, title: st.title.trim() }));
    // Text left in "Add a step…" without pressing + still counts.
    const pending = newStep.trim();
    if (pending) steps.push({ id: newId(), title: pending.slice(0, 120), doneAt: null });
    return steps.length ? steps : [{ id: newId(), title: goalTitle, doneAt: null }];
  }

  function save() {
    if (!canSave) return;
    const goal: Goal = {
      ...draft,
      title: goalTitle,
      steps: finalSteps(),
      target: draft.kind === "counter" ? target : draft.target,
      current:
        draft.kind === "counter" ? Math.min(Math.max(0, Math.floor(Number(draft.current) || 0)), target) : draft.current,
      unit: draft.unit.trim().slice(0, 30),
    };
    app.saveGoal(game.id, $state.snapshot(goal) as Goal);
    app.setShortcut(game.id, shortcut);
    onclose();
  }

  function remove() {
    app.saveGoal(game.id, null);
    app.setShortcut(game.id, null);
    onclose();
  }
</script>

<Sheet title="Goal for {game.title}" {onclose}>
  {#snippet note()}
    {#if draft.kind === "steps"}
      Break the game into steps. Tap <b>Step done</b> on the panel to advance.
    {:else}
      Counters are great for collectibles, wins or chapters. Tap <b>+1</b> on the panel to advance.
    {/if}
  {/snippet}

  <div class="flab">Goal</div>
  <input bind:value={draft.title} placeholder={DEFAULT_TITLE} maxlength="80" />

  <div class="flab gap">Track by</div>
  <div class="seg">
    <button class:on={draft.kind === "steps"} onclick={() => (draft.kind = "steps")}>Checklist of steps</button>
    <button class:on={draft.kind === "counter"} onclick={() => (draft.kind = "counter")}>Counter</button>
  </div>

  {#if draft.kind === "steps"}
    <div class="flab gap">Steps · {doneCount} of {draft.steps.length} done</div>
    <ul class="list steps">
      {#each draft.steps as step, i (step.id)}
        <li
          class="item"
          class:donestep={step.doneAt !== null}
          class:over={overIndex === i && dragIndex !== i}
          class:dragging={dragIndex === i}
          draggable="true"
          ondragstart={(e) => {
            dragIndex = i;
            e.dataTransfer?.setData("text/plain", String(i));
          }}
          ondragover={(e) => {
            e.preventDefault();
            overIndex = i;
          }}
          ondrop={(e) => {
            e.preventDefault();
            drop(i);
          }}
          ondragend={() => (dragIndex = overIndex = null)}
        >
          <button class="check" class:on={step.doneAt !== null} aria-label="Toggle done" onclick={() => toggle(i)}>
            {#if step.doneAt !== null}<Icon name="check" size={11} />{/if}
          </button>
          <input class="steptitle" bind:value={step.title} maxlength="120" aria-label="Step {i + 1}" />
          {#if i === firstOpen}<span class="badge">Next</span>{/if}
          <span class="grip" title="Drag to reorder"><Icon name="grip" /></span>
          <button class="x" aria-label="Remove step" onclick={() => draft.steps.splice(i, 1)}><Icon name="x" /></button>
        </li>
      {/each}
    </ul>
    <form class="addrow" style="margin-top:8px" onsubmit={addStep}>
      <input bind:this={stepInput} bind:value={newStep} placeholder="Add a step…" maxlength="120" />
      <button class="add" type="submit" disabled={!newStep.trim()} aria-label="Add step"><Icon name="plus" /></button>
    </form>
    {#if cleanSteps.length === 0 && !newStep.trim()}
      <p class="sc-hint">No steps needed: saving creates one step, “{goalTitle}”.</p>
    {/if}
  {:else}
    <div class="two gap">
      <div><div class="flab">Current</div><input type="number" min="0" bind:value={draft.current} /></div>
      <div><div class="flab">Target</div><input type="number" min="1" bind:value={draft.target} /></div>
    </div>
    <div class="flab gap">Unit label (optional)</div>
    <input bind:value={draft.unit} placeholder="e.g. feathers, wins, chapters" maxlength="30" />
  {/if}

  <div class="flab gap">Global shortcut (optional)</div>
  <ShortcutRecorder
    value={shortcut}
    onchange={(accel) => {
      const conflict = accel ? app.shortcutConflict(game.id, accel) : null;
      if (!conflict) shortcut = accel;
      return conflict;
    }}
  />
  <p class="sc-hint">
    Works even while a game is focused: each press {draft.kind === "steps" ? "ticks off the next step" : "adds 1"}.
  </p>

  {#snippet actions()}
    {#if game.goal}<button class="btn ghost danger" onclick={remove}>Remove goal</button>{/if}
    <button class="btn ghost" onclick={onclose}>Cancel</button>
    <button class="btn primary" disabled={!canSave} onclick={save}>Save goal</button>
  {/snippet}
</Sheet>

<style>
  .sc-hint {
    font-size: 11px;
    color: var(--faint);
    margin-top: 6px;
  }
  .gap {
    margin-top: 12px;
  }
  .two {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  .steps .item {
    padding: 4px 6px 4px 10px;
    cursor: grab;
  }
  .steps .item.dragging {
    opacity: 0.4;
  }
  .steps .item.over {
    border-color: var(--accent);
  }
  .steptitle {
    flex: 1;
    border: 0 !important;
    background: transparent !important;
    box-shadow: none !important;
    padding: 5px 2px !important;
  }
  .donestep .steptitle {
    color: var(--muted);
    text-decoration: line-through;
  }
  .grip {
    color: var(--faint);
    display: grid;
    place-items: center;
  }
  .danger:hover:not(:disabled) {
    color: var(--danger) !important;
    border-color: rgba(248, 113, 113, 0.4) !important;
  }
</style>
