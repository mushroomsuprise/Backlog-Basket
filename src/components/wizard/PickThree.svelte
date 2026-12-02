<script lang="ts">
  import { blockReason, countCategory } from "../../lib/logic";
  import { app } from "../../lib/store.svelte";
  import { MAX_PER_CATEGORY, SLOT_COUNT, type Category, type Game } from "../../lib/types";
  import Icon from "../Icon.svelte";

  let { picks = $bindable() }: { picks: string[] } = $props();

  const picked = $derived(picks.map((id) => app.byId(id)).filter((g): g is Game => !!g));

  function toggle(g: Game) {
    if (picks.includes(g.id)) picks = picks.filter((id) => id !== g.id);
    else if (blockReason(picked, g) === null) picks = [...picks, g.id];
  }

  const columns: { cat: Category; title: string }[] = [
    { cat: "low", title: "Low commitment" },
    { cat: "high", title: "High commitment" },
  ];

  const remaining = $derived(SLOT_COUNT - picked.length);
  const neededCat = $derived.by((): Category | null => {
    // If one category is already at its limit, the rest must come from the other.
    if (countCategory(picked, "low") >= MAX_PER_CATEGORY) return "high";
    if (countCategory(picked, "high") >= MAX_PER_CATEGORY) return "low";
    return null;
  });
</script>

<div class="label"><Icon name="target" />Step 2 of 3</div>
<h2 style="margin-top:6px">Pick your three games</h2>
<p class="sub">Choose {SLOT_COUNT} to focus on, no more than {MAX_PER_CATEGORY} from either category.</p>

<div class="cols">
  {#each columns as col (col.cat)}
    <section class="col">
      <div class="colhead">
        {col.title}
        <span class="pill {col.cat}">{countCategory(picked, col.cat)} / {MAX_PER_CATEGORY}</span>
      </div>
      <ul class="list scroll">
        {#each app.openGames.filter((g) => g.category === col.cat) as g (g.id)}
          {@const on = picks.includes(g.id)}
          {@const reason = on ? null : blockReason(picked, g)}
          <li>
            <button class="item" class:sel={on} disabled={!!reason} aria-pressed={on} onclick={() => toggle(g)}>
              <span class="check">{#if on}<Icon name="check" size={11} />{/if}</span>
              <span class="grow">{g.title}</span>
              {#if reason === "category-limit"}<span class="why">limit reached</span>{/if}
            </button>
          </li>
        {/each}
      </ul>
    </section>
  {/each}
</div>

<div class="rule">
  <span class="counter"><b>{picked.length}</b> / {SLOT_COUNT} picked</span>
  {#if remaining === 0}
    <span>Nice mix. Ready to go.</span>
  {:else if neededCat}
    <span>Pick {remaining === 1 ? "one more" : remaining + " more"} from</span>
    <span class="pill {neededCat}">{neededCat === "low" ? "Low" : "High"} commitment</span>
  {:else}
    <span>Pick {remaining} more.</span>
  {/if}
</div>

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
    font-weight: 650;
    font-size: 14px;
  }
  .colhead .pill {
    margin-left: auto;
  }
  .scroll {
    overflow: auto;
    margin-top: 10px;
    min-height: 0;
  }
  .rule {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-top: 14px;
    color: var(--muted);
  }
  .counter {
    font-weight: 700;
    color: var(--text);
    background: var(--card2);
    border: 1px solid var(--line);
    border-radius: 999px;
    padding: 3px 10px;
  }
  .counter b {
    color: var(--accent2);
  }
</style>
