<script lang="ts">
  import { formatDate } from "../../lib/logic";
  import { app } from "../../lib/store.svelte";
  import AddGame from "../AddGame.svelte";
  import Icon from "../Icon.svelte";
  import Sheet from "./Sheet.svelte";

  let { onclose }: { onclose: () => void } = $props();

  type Tab = "low" | "high" | "done";
  let tab = $state<Tab>("low");

  const low = $derived(app.openGames.filter((g) => g.category === "low"));
  const high = $derived(app.openGames.filter((g) => g.category === "high"));
  const list = $derived(tab === "low" ? low : high);
</script>

<Sheet title="Your basket" {onclose}>
  {#snippet note()}Add or remove games. Active games can't be removed.{/snippet}

  <div class="seg">
    <button class:on={tab === "low"} onclick={() => (tab = "low")}>Low<span class="c">{low.length}</span></button>
    <button class:on={tab === "high"} onclick={() => (tab = "high")}>High<span class="c">{high.length}</span></button>
    <button class:on={tab === "done"} onclick={() => (tab = "done")}>
      Done<span class="c">{app.completedGames.length}</span>
    </button>
  </div>

  {#if tab === "done"}
    <ul class="list gap">
      {#each app.completedGames as g (g.id)}
        <li class="item">
          <span class="tro"><Icon name="trophy" /></span>
          <span class="grow">{g.title}</span>
          <span class="pill {g.category}">{g.category === "low" ? "Low" : "High"}</span>
          <span class="why">{formatDate(g.completedAt!)}</span>
        </li>
      {:else}
        <li class="empty-note">No completed games yet. You've got this.</li>
      {/each}
    </ul>
  {:else}
    {#key tab}
      <div class="gap">
        <AddGame category={tab} placeholder="Add a {tab}-commitment game…" />
      </div>
    {/key}
    <ul class="list gap">
      {#each list as g (g.id)}
        <li class="item">
          <span class="grow">{g.title}</span>
          {#if app.isActive(g.id)}
            <span class="badge">Active</span>
          {:else}
            <button class="x" aria-label="Remove {g.title}" onclick={() => app.removeGame(g.id)}><Icon name="x" /></button>
          {/if}
        </li>
      {:else}
        <li class="empty-note">Nothing here yet.</li>
      {/each}
    </ul>
  {/if}

  {#snippet actions()}
    <button class="btn primary" onclick={onclose}>Done</button>
  {/snippet}
</Sheet>

<style>
  .gap {
    margin-top: 10px;
  }
  .tro {
    color: var(--green);
    display: grid;
  }
</style>
