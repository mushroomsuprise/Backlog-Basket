<script lang="ts">
  import { app } from "../../lib/store.svelte";
  import type { Category } from "../../lib/types";
  import AddGame from "../AddGame.svelte";
  import Icon from "../Icon.svelte";

  let { lowCount, highCount, ready }: { lowCount: number; highCount: number; ready: boolean } = $props();

  const columns: { cat: Category; title: string; tag: string; hint: string }[] = [
    { cat: "low", title: "Low commitment", tag: "Low", hint: "Easy to pick up and play when you're low on energy." },
    { cat: "high", title: "High commitment", tag: "High", hint: "Demanding games that need your full focus." },
  ];

  const hint = $derived(
    lowCount === 0
      ? "Add at least one low-commitment game."
      : highCount === 0
        ? "Add at least one high-commitment game."
        : "Add at least 3 games in total.",
  );
</script>

<div class="label"><Icon name="list" />Step 1 of 3</div>
<h2 style="margin-top:6px">Fill your basket</h2>
<p class="sub">Add the games you've been meaning to finish, sorted by how much brain power they take.</p>

<div class="cols">
  {#each columns as col (col.cat)}
    <section class="col">
      <div class="colhead">{col.title} <span class="pill {col.cat}">{col.tag}</span></div>
      <div class="colhint">{col.hint}</div>
      <AddGame category={col.cat} autofocus={col.cat === "low"} />
      <ul class="list scroll">
        {#each app.openGames.filter((g) => g.category === col.cat) as g (g.id)}
          <li class="item">
            <span class="grow">{g.title}</span>
            <button class="x" aria-label="Remove {g.title}" onclick={() => app.removeGame(g.id)}><Icon name="x" /></button>
          </li>
        {:else}
          <li class="empty-note">Nothing here yet.</li>
        {/each}
      </ul>
    </section>
  {/each}
</div>
{#if !ready}<p class="need">{hint}</p>{/if}

<style>
  .cols {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 14px;
    margin-top: 18px;
    flex: 1;
    min-height: 0;
  }
  .col {
    background: var(--page);
    border: 1px solid var(--line);
    border-radius: 12px;
    padding: 14px;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .colhead {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 3px;
    font-weight: 650;
    font-size: 14px;
  }
  .colhead .pill {
    margin-left: auto;
  }
  .colhint {
    font-size: 12px;
    color: var(--muted);
    margin-bottom: 12px;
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
