<script lang="ts">
  import { cleanTwitchInput, isValidTwitch } from "../../lib/logic";
  import { app } from "../../lib/store.svelte";
  import { syncConfigured } from "../../lib/sync";
  import { SLOT_COUNT } from "../../lib/types";
  import Icon from "../Icon.svelte";
  import RestoreSheet from "../panel/RestoreSheet.svelte";
  import FillBasket from "./FillBasket.svelte";
  import PickThree from "./PickThree.svelte";
  import TwitchStep from "./TwitchStep.svelte";
  import Welcome from "./Welcome.svelte";

  // Resume mid-setup if games were already added in a previous session.
  let step = $state(app.games.length ? 1 : 0);
  let picks = $state<string[]>([]);
  let twitch = $state(app.data.twitchUsername);
  let restoring = $state(false);

  // Drop picks for games removed after going back a step.
  const validPicks = $derived(picks.filter((id) => app.byId(id)));

  const lowCount = $derived(app.openGames.filter((g) => g.category === "low").length);
  const highCount = $derived(app.openGames.filter((g) => g.category === "high").length);
  const basketReady = $derived(lowCount >= 1 && highCount >= 1 && lowCount + highCount >= SLOT_COUNT);

  const canNext = $derived(
    step === 0 ||
      (step === 1 && basketReady) ||
      (step === 2 && validPicks.length === SLOT_COUNT) ||
      (step === 3 && isValidTwitch(cleanTwitchInput(twitch))),
  );

  function next() {
    if (!canNext) return;
    if (step < 3) {
      if (step === 1) picks = validPicks;
      step += 1;
    } else {
      app.finishSetup(validPicks, cleanTwitchInput(twitch));
    }
  }
</script>

<div class="wizard">
  {#if step === 0}
    <Welcome />
  {:else}
    <div class="progress" aria-hidden="true">
      {#each [1, 2, 3] as i}<i class:on={i <= step}></i>{/each}
    </div>
    {#if step === 1}
      <FillBasket {lowCount} {highCount} ready={basketReady} />
    {:else if step === 2}
      <PickThree bind:picks />
    {:else}
      <TwitchStep bind:value={twitch} picks={validPicks} />
    {/if}
  {/if}

  <div class="footer">
    {#if step > 0}
      <button class="btn ghost" onclick={() => (step -= 1)}>Back</button>
    {:else if syncConfigured}
      <button class="btn ghost" onclick={() => (restoring = true)}><Icon name="key" />I have a recovery code</button>
    {:else}
      <span></span>
    {/if}
    <button class="btn primary" disabled={!canNext} onclick={next}>
      {#if step === 0}Get started{:else if step < 3}Next{:else}<Icon name="check" />Finish setup{/if}
    </button>
  </div>
</div>

{#if restoring}
  <RestoreSheet onclose={() => (restoring = false)} replacing={app.games.length > 0} />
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
    transition: background 0.2s;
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
