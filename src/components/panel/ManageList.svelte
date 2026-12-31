<script lang="ts">
  import { formatDate } from "../../lib/logic";
  import { app } from "../../lib/store.svelte";
  import type { Game } from "../../lib/types";
  import AddGame from "../AddGame.svelte";
  import Icon from "../Icon.svelte";
  import Sheet from "./Sheet.svelte";

  let { onclose }: { onclose: () => void } = $props();

  type Tab = "low" | "high" | "done";
  let tab = $state<Tab>("low");

  const low = $derived(app.openGames.filter((g) => g.category === "low"));
  const high = $derived(app.openGames.filter((g) => g.category === "high"));
  const list = $derived(tab === "low" ? low : high);

  /** Active or finished game waiting for a second click, since removing it loses progress or history. */
  let confirmId = $state<string | null>(null);

  function remove(g: Game) {
    if (confirmId !== g.id && (app.isActive(g.id) || g.completedAt !== null)) {
      confirmId = g.id;
      return;
    }
    confirmId = null;
    app.removeGame(g.id);
  }

  function show(next: Tab) {
    tab = next;
    confirmId = null;
  }
</script>

{#snippet removal(g: Game)}
  {#if confirmId === g.id}
    <button class="btn ghost sm" onclick={() => (confirmId = null)}>Cancel</button>
    <button class="btn ghost sm danger" aria-label="Confirm removing {g.title}" onclick={() => remove(g)}>Remove</button>
  {:else}
    <button class="x" aria-label="Remove {g.title}" onclick={() => remove(g)}><Icon name="x" /></button>
  {/if}
{/snippet}

<Sheet title="Your basket" {onclose}>
  {#snippet note()}Add or remove games. Removing an active game empties its slot.{/snippet}

  <div class="seg">
    <button class:on={tab === "low"} onclick={() => show("low")}>Low<span class="c">{low.length}</span></button>
    <button class:on={tab === "high"} onclick={() => show("high")}>High<span class="c">{high.length}</span></button>
    <button class:on={tab === "done"} onclick={() => show("done")}>
      Done<span class="c">{app.completedGames.length}</span>
    </button>
  </div>

  {#if tab === "done"}
    <ul class="list gap">
      {#each app.completedGames as g (g.id)}
        <li class="item">
          <span class="tro"><Icon name="trophy" /></span>
          <span class="grow">{g.title}</span>
          {#if confirmId !== g.id}
            <span class="pill {g.category}">{g.category === "low" ? "Low" : "High"}</span>
            <span class="why">{formatDate(g.completedAt!)}</span>
          {/if}
          {@render removal(g)}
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
          {#if app.isActive(g.id)}<span class="badge">Active</span>{/if}
          {@render removal(g)}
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
  .danger {
    color: var(--danger);
    border-color: color-mix(in srgb, var(--danger) 40%, transparent);
  }
  .danger:hover {
    color: var(--danger);
    border-color: var(--danger);
  }
  .tro {
    color: var(--green);
    display: grid;
  }
</style>
