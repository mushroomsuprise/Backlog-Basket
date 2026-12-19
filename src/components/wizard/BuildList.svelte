<script lang="ts">
  import { app } from "../../lib/store.svelte";
  import { SLOT_COUNT } from "../../lib/types";
  import AddGame from "../AddGame.svelte";
  import Icon from "../Icon.svelte";

  const games = $derived(app.openGames);
  const needed = $derived(Math.max(0, SLOT_COUNT - games.length));
</script>

<div class="label"><Icon name="list" />Step 1 of 4<span class="right">{games.length} in your list</span></div>
<h2 style="margin-top:6px">List your backlog</h2>
<p class="sub">Add every game you've been meaning to play or finish. No sorting yet, that's the next step.</p>

<div class="box">
  <AddGame category={null} placeholder="Add a game… (or paste a list, one per line)" autofocus />
  <ul class="list scroll">
    {#each games as g (g.id)}
      <li class="item">
        <span class="grow">{g.title}</span>
        {#if !g.unsorted}<span class="pill {g.category}">{g.category === "low" ? "Low" : "High"}</span>{/if}
        <button class="x" aria-label="Remove {g.title}" onclick={() => app.removeGame(g.id)}><Icon name="x" /></button>
      </li>
    {:else}
      <li class="empty-note">Nothing here yet. Start with whatever comes to mind.</li>
    {/each}
  </ul>
</div>
{#if needed > 0}
  <p class="need">Add at least {needed} more game{needed === 1 ? "" : "s"} to continue.</p>
{/if}

<style>
  .box {
    background: var(--page);
    border: 1px solid var(--line);
    border-radius: 12px;
    padding: 14px;
    margin-top: 18px;
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
  }
  .scroll {
    overflow: auto;
    margin-top: 10px;
    min-height: 0;
  }
  .need {
    font-size: 12px;
    color: var(--faint);
    margin-top: 10px;
  }
</style>
