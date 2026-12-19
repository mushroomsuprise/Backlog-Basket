<script lang="ts">
  import { cubicOut } from "svelte/easing";
  import { blockReason, cleanTwitchInput, isValidTwitch } from "../../lib/logic";
  import { app } from "../../lib/store.svelte";
  import { SLOT_COUNT, type Game } from "../../lib/types";
  import Icon from "../Icon.svelte";
  import ImportSheet from "../panel/ImportSheet.svelte";
  import BuildList from "./BuildList.svelte";
  import PickThree from "./PickThree.svelte";
  import SortGames from "./SortGames.svelte";
  import TwitchStep from "./TwitchStep.svelte";
  import Welcome from "./Welcome.svelte";

  // Steps: 0 welcome, 1 list the backlog, 2 sort it, 3 pick three, 4 Twitch.
  const LAST = 4;

  // Resume mid-setup if games were already added in a previous session.
  let step = $state(app.games.length ? (app.unsortedGames.length ? 2 : 1) : 0);
  let picks = $state<string[]>([]);
  let twitch = $state(app.data.twitchUsername);
  let restoring = $state(false);

  // Drop picks for games removed after going back a step.
  const validPicks = $derived(picks.filter((id) => app.byId(id)));

  const sorted = $derived(app.openGames.filter((g) => !g.unsorted));
  const sortReady = $derived(
    app.unsortedGames.length === 0 &&
      sorted.some((g) => g.category === "low") &&
      sorted.some((g) => g.category === "high"),
  );

  const canNext = $derived(
    step === 0 ||
      (step === 1 && app.openGames.length >= SLOT_COUNT) ||
      (step === 2 && sortReady) ||
      (step === 3 && validPicks.length === SLOT_COUNT) ||
      (step === 4 && isValidTwitch(cleanTwitchInput(twitch))),
  );

  /** Keeps earlier picks that still fit the rules (a game may have been re-sorted since). */
  function keepValidPicks(): string[] {
    const kept: Game[] = [];
    for (const id of validPicks) {
      const g = app.byId(id);
      if (g && blockReason(kept, g) === null) kept.push(g);
    }
    return kept.map((g) => g.id);
  }

  /* ---------- step changes ---------- */

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  /** 1 when moving forward, -1 going back: the new step slides in from that side. */
  let dir = $state(1);

  function stepIn(_node: Element) {
    return {
      duration: reduceMotion ? 0 : 280,
      easing: cubicOut,
      css: (t: number, u: number) => `transform: translateX(${u * dir * 24}px); opacity: ${t};`,
    };
  }

  function go(to: number) {
    dir = to > step ? 1 : -1;
    step = to;
  }

  function next() {
    if (!canNext) return;
    if (step < LAST) {
      if (step === 2) picks = keepValidPicks();
      go(step + 1);
    } else {
      app.finishSetup(validPicks, cleanTwitchInput(twitch));
    }
  }

  // Back on the list after sorting: offer to sort everything again, not just new games.
  const canResort = $derived(step === 1 && sorted.length > 0 && app.openGames.length >= SLOT_COUNT);

  function resort() {
    app.unsortGames(app.openGames.map((g) => g.id));
    go(2);
  }
</script>

<div class="wizard">
  {#if step > 0}
    <div class="progress" aria-hidden="true">
      {#each [1, 2, 3, 4] as i}<i class:on={i <= step}></i>{/each}
    </div>
  {/if}
  {#key step}
    <div class="body" in:stepIn>
      {#if step === 0}
        <Welcome />
      {:else if step === 1}
        <BuildList />
      {:else if step === 2}
        <SortGames />
      {:else if step === 3}
        <PickThree bind:picks />
      {:else}
        <TwitchStep bind:value={twitch} picks={validPicks} />
      {/if}
    </div>
  {/key}

  <div class="footer">
    {#if step > 0}
      <button class="btn ghost" onclick={() => go(step - 1)}>Back</button>
    {:else}
      <button class="btn ghost" onclick={() => (restoring = true)}><Icon name="upload" />Import a backup</button>
    {/if}
    <div class="go">
      {#if canResort}
        <button class="btn outline" onclick={resort}><Icon name="swap" />Re-sort games</button>
      {/if}
      <button class="btn primary" disabled={!canNext} onclick={next}>
        {#if step === 0}Get started{:else if step < LAST}Next{:else}<Icon name="check" />Finish setup{/if}
      </button>
    </div>
  </div>
</div>

{#if restoring}
  <ImportSheet onclose={() => (restoring = false)} replacing={app.games.length > 0} />
{/if}

<style>
  .wizard {
    height: 100%;
    display: flex;
    flex-direction: column;
    padding: 26px 30px;
    min-height: 0;
  }
  .progress {
    display: flex;
    gap: 6px;
    margin-bottom: 20px;
  }
  .progress i {
    height: 3px;
    flex: 1;
    border-radius: 3px;
    background: var(--line);
    transition: background 0.35s ease;
  }
  .body {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .go {
    display: flex;
    gap: 8px;
  }
  .progress i.on {
    background: var(--accent);
  }
  .footer {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-top: auto;
    padding-top: 18px;
  }
</style>
