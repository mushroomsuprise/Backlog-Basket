<script lang="ts">
  import { tick } from "svelte";
  import { randomItem } from "../../lib/logic";
  import { app } from "../../lib/store.svelte";
  import { MAX_PER_CATEGORY, type Category } from "../../lib/types";
  import Icon from "../Icon.svelte";
  import Sheet from "./Sheet.svelte";

  let { slot, onclose }: { slot: number; onclose: () => void } = $props();

  const current = $derived(app.slots[slot]);
  const candidates = $derived(app.candidatesFor(slot));
  let query = $state("");
  let selected = $state<string | null>(null);

  const filtered = $derived(
    candidates.filter((g) => g.title.toLowerCase().includes(query.trim().toLowerCase())),
  );
  // A category with no candidates while it still has open, inactive games is at its limit.
  const blocked = $derived(
    (["low", "high"] as Category[]).filter(
      (c) =>
        !candidates.some((g) => g.category === c) &&
        app.openGames.some((g) => g.category === c && !app.isActive(g.id)),
    ),
  );

  const groups: { cat: Category; title: string }[] = [
    { cat: "high", title: "High commitment" },
    { cat: "low", title: "Low commitment" },
  ];

  /** Selects a random game (within the search, if any) so the user can confirm it or roll again. */
  async function pickRandom() {
    const pool = filtered.length ? filtered : candidates;
    const others = pool.filter((g) => g.id !== selected);
    const g = randomItem(others.length ? others : pool);
    if (!g) return;
    selected = g.id;
    await tick();
    document.getElementById(`cand-${g.id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  function swap() {
    if (!selected) return;
    app.putInSlot(slot, selected);
    onclose();
  }
</script>

<Sheet title={current ? "Change game" : "Choose next game"} {onclose}>
  {#snippet note()}
    {#if current}
      Replace <b>{current.title}</b> with… (max {MAX_PER_CATEGORY} per category). Its goal progress is kept if you come back to it.
    {:else}
      Pick a game for slot {slot + 1} (max {MAX_PER_CATEGORY} per category).
    {/if}
  {/snippet}

  {#if candidates.length === 0}
    <p class="empty-note">
      No games can go in this slot right now. Add more games with <b>Manage list</b>.
    </p>
  {:else}
    {#if candidates.length > 6}
      <div class="search">
        <Icon name="search" />
        <input bind:value={query} placeholder="Search the basket" aria-label="Search the basket" />
      </div>
    {/if}
    {#each groups as grp (grp.cat)}
      {@const list = filtered.filter((g) => g.category === grp.cat)}
      {#if list.length}
        <div class="flab gap">{grp.title}</div>
        <ul class="list">
          {#each list as g (g.id)}
            <li>
              <button
                id="cand-{g.id}"
                class="item"
                class:sel={selected === g.id}
                onclick={() => (selected = g.id)}
                ondblclick={() => {
                  selected = g.id;
                  swap();
                }}
              >
                <span class="check">{#if selected === g.id}<Icon name="check" size={11} />{/if}</span>
                <span class="grow">{g.title}</span>
                {#if g.goal}<span class="why">goal set</span>{/if}
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    {/each}
    {#if filtered.length === 0}<p class="empty-note">No matches.</p>{/if}
  {/if}
  {#each blocked as c (c)}
    <p class="limit">
      {c === "low" ? "Low" : "High"}-commitment games are hidden: you already have {MAX_PER_CATEGORY} active.
    </p>
  {/each}

  {#snippet actions()}
    <button class="btn ghost" onclick={onclose}>Cancel</button>
    <button class="btn ghost" disabled={candidates.length === 0} onclick={pickRandom}>
      <Icon name="dice" />Random
    </button>
    <button class="btn primary" disabled={!selected} onclick={swap}>{current ? "Swap in" : "Add to goals"}</button>
  {/snippet}
</Sheet>

<style>
  .search {
    display: flex;
    align-items: center;
    gap: 8px;
    background: var(--bg);
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 0 10px;
    color: var(--muted);
  }
  .search:focus-within {
    border-color: var(--accent);
    box-shadow: var(--focus-ring);
  }
  .search input {
    border: 0 !important;
    box-shadow: none !important;
    background: transparent;
    padding: 9px 0;
  }
  .gap {
    margin-top: 10px;
  }
  .limit {
    font-size: 12px;
    color: var(--faint);
    margin-top: 12px;
  }
</style>
