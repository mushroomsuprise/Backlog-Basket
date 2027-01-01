<script lang="ts">
  import { flip } from "svelte/animate";
  import { cubicIn, cubicOut } from "svelte/easing";
  import { crossfade, fade } from "svelte/transition";
  import { app } from "../../lib/store.svelte";
  import type { Category } from "../../lib/types";
  import Icon from "../Icon.svelte";

  const choices: { cat: Category; title: string; hint: string; key: string }[] = [
    { cat: "low", title: "Low commitment", hint: "Easy to pick up and play when you're low on energy.", key: "←" },
    { cat: "high", title: "High commitment", hint: "Demanding games that need your full focus.", key: "→" },
  ];

  const queue = $derived(app.unsortedGames);
  const current = $derived(queue[0] ?? null);
  const total = $derived(app.openGames.length);
  const position = $derived(total - queue.length + 1);

  const low = $derived(app.openGames.filter((g) => !g.unsorted && g.category === "low"));
  const high = $derived(app.openGames.filter((g) => !g.unsorted && g.category === "high"));
  const missing = $derived<Category | null>(low.length === 0 ? "low" : high.length === 0 ? "high" : null);

  /* ---------- motion ---------- */

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ms = (n: number) => (reduceMotion ? 0 : n);

  /** -1 = toward Low (left), 1 = toward High (right), 0 = straight up/down (no side). */
  type Side = -1 | 0 | 1;

  /** The card leaving: swipes and tilts toward the side it was sorted to, or sinks back if 0. */
  function cardOut(_node: Element, { side }: { side: Side }) {
    return {
      duration: ms(side ? 300 : 200),
      easing: cubicIn,
      css: (t: number, u: number) =>
        side
          ? `transform: translateX(${u * side * 140}px) rotate(${u * side * 9}deg); opacity: ${t};`
          : `transform: scale(${1 - u * 0.06}); opacity: ${t};`,
    };
  }

  /** The card arriving: rises into place, or (after Undo) swings back in from the side it left by. */
  function cardIn(_node: Element, { side }: { side: Side }) {
    return {
      delay: ms(side ? 0 : 90),
      duration: ms(side ? 340 : 320),
      easing: cubicOut,
      css: (t: number, u: number) =>
        side
          ? `transform: translateX(${u * side * 140}px) rotate(${u * side * 9}deg); opacity: ${t};`
          : `transform: translateY(${u * 14}px) scale(${0.94 + t * 0.06}); opacity: ${t};`,
    };
  }

  // Games moving between the two summary columns glide across instead of jumping.
  const [send, receive] = crossfade({
    duration: ms(320),
    easing: cubicOut,
    fallback: (node) => fade(node, { duration: ms(160) }),
  });

  /* ---------- sorting ---------- */

  /** Games sorted on this screen, newest last, with the side each went to, for Undo. */
  let history = $state<{ id: string; side: Side }[]>([]);
  let outSide = $state<Side>(0);
  let inSide = $state<Side>(0);
  /** Briefly lights up the button that was chosen (also for keyboard picks). */
  let pressed = $state<Category | null>(null);
  let pressTimer: ReturnType<typeof setTimeout> | undefined;

  function choose(cat: Category) {
    if (!current) return;
    const side: Side = cat === "low" ? -1 : 1;
    outSide = side;
    inSide = 0;
    history = [...history, { id: current.id, side }];
    pressed = cat;
    clearTimeout(pressTimer);
    pressTimer = setTimeout(() => (pressed = null), 240);
    app.sortGame(current.id, cat);
  }

  function undo() {
    const last = history.at(-1);
    if (!last) return;
    history = history.slice(0, -1);
    outSide = 0;
    inSide = last.side;
    app.unsortGames([last.id]);
  }

  function sortAgain() {
    history = [];
    outSide = 0;
    inSide = 0;
    app.unsortGames(app.openGames.map((g) => g.id));
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (current && (k === "arrowleft" || k === "l")) choose("low");
    else if (current && (k === "arrowright" || k === "h")) choose("high");
    else if (k === "backspace" || k === "z") undo();
    else return;
    e.preventDefault();
  }
</script>

<svelte:window {onkeydown} />

<div class="label">
  <Icon name="swap" />Step 2 of 3
  {#if current}<span class="right">{position} of {total}</span>{/if}
</div>

{#if current}
  <h2 style="margin-top:6px">Sort your backlog</h2>
  <p class="sub">How much brain power does this one take?</p>

  <div class="stage">
    <div class="meter" aria-hidden="true"><i style="width:{((position - 1) / total) * 100}%"></i></div>
    <!-- Old and new cards share one grid cell, so they overlap mid-animation instead of pushing the layout. -->
    <div class="deck">
      {#key current.id}
        <div class="card" in:cardIn={{ side: inSide }} out:cardOut={{ side: outSide }}>
          {current.title}
        </div>
      {/key}
    </div>
    <div class="choices">
      {#each choices as c (c.cat)}
        <button class="choice {c.cat}" class:pressed={pressed === c.cat} onclick={() => choose(c.cat)}>
          <span class="top"><b>{c.title}</b><kbd>{c.key}</kbd></span>
          <span class="hint">{c.hint}</span>
        </button>
      {/each}
    </div>
    <button class="undo" disabled={!history.length} onclick={undo}><Icon name="undo" size={12} />Undo</button>
  </div>
{:else}
  <div class="summary" in:fade={{ duration: ms(220) }}>
  <h2 style="margin-top:6px">All sorted</h2>
  <p class="sub">Here's how your backlog shakes out. Click a game to move it to the other side.</p>

  <div class="cols">
    {#each [{ cat: "low" as Category, title: "Low commitment", list: low }, { cat: "high" as Category, title: "High commitment", list: high }] as col (col.cat)}
      <section class="col">
        <div class="colhead">{col.title} <span class="pill {col.cat}">{col.list.length}</span></div>
        <ul class="list scroll">
          {#each col.list as g (g.id)}
            <li in:receive={{ key: g.id }} out:send={{ key: g.id }} animate:flip={{ duration: ms(260), easing: cubicOut }}>
              <button
                class="item move"
                title="Move to {col.cat === 'low' ? 'High' : 'Low'} commitment"
                onclick={() => app.sortGame(g.id, col.cat === "low" ? "high" : "low")}
              >
                <span class="grow">{g.title}</span>
                <span class="arrow"><Icon name="swap" size={12} /></span>
              </button>
            </li>
          {:else}
            <li class="empty-note">Nothing here.</li>
          {/each}
        </ul>
      </section>
    {/each}
  </div>
  <div class="after">
    {#if missing}
      <span class="warn">
        You need at least one {missing === "low" ? "low" : "high"}-commitment game to pick a mix of three. Move one
        over, or go back and add more.
      </span>
    {:else}
      <span>Looks good.</span>
    {/if}
    <button class="btn ghost sm" onclick={sortAgain}><Icon name="undo" size={12} />Sort again</button>
  </div>
  </div>
{/if}

<style>
  .stage {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 18px;
    min-height: 0;
    /* A card swiping away shouldn't make the window scroll sideways. */
    overflow: hidden;
    padding: 6px;
  }
  .meter {
    width: 100%;
    max-width: 460px;
    height: 4px;
    border-radius: 4px;
    background: var(--line);
    overflow: hidden;
  }
  .meter i {
    display: block;
    height: 100%;
    background: var(--accent);
    transition: width 0.45s cubic-bezier(0.22, 1, 0.36, 1);
  }
  .deck {
    display: grid;
    width: 100%;
    max-width: 460px;
  }
  .card {
    grid-area: 1 / 1;
    will-change: transform, opacity;
    min-height: 96px;
    display: grid;
    place-items: center;
    text-align: center;
    padding: 18px 22px;
    font-size: 22px;
    font-weight: 700;
    letter-spacing: -0.01em;
    background: var(--card);
    border: 1px solid var(--line2);
    border-radius: 14px;
    overflow-wrap: anywhere;
  }
  .choices {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
    width: 100%;
    max-width: 460px;
  }
  .choice {
    display: flex;
    flex-direction: column;
    gap: 4px;
    text-align: left;
    padding: 12px 14px;
    border-radius: 12px;
    border: 1px solid var(--line);
    background: var(--page);
    transition:
      border-color 0.18s ease,
      background 0.18s ease,
      box-shadow 0.25s ease,
      transform 0.18s cubic-bezier(0.22, 1, 0.36, 1);
  }
  .choice:hover {
    transform: translateY(-2px);
  }
  .choice:active,
  .choice.pressed {
    transform: translateY(1px) scale(0.98);
    transition-duration: 0.08s;
  }
  .choice.low.pressed {
    border-color: var(--low);
    background: var(--low-bg);
    box-shadow: 0 0 0 4px color-mix(in srgb, var(--low) 18%, transparent);
  }
  .choice.high.pressed {
    border-color: var(--high);
    background: var(--high-bg);
    box-shadow: 0 0 0 4px color-mix(in srgb, var(--high) 18%, transparent);
  }
  .choice .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .choice b {
    font-size: 14px;
  }
  .choice .hint {
    font-size: 12px;
    color: var(--muted);
  }
  .choice kbd {
    font: inherit;
    font-size: 11px;
    font-weight: 700;
    padding: 1px 7px;
    border-radius: 5px;
  }
  .choice.low b,
  .choice.low kbd {
    color: var(--low);
  }
  .choice.low kbd {
    background: var(--low-bg);
  }
  .choice.low:hover {
    border-color: var(--low);
    background: var(--low-bg);
  }
  .choice.high b,
  .choice.high kbd {
    color: var(--high);
  }
  .choice.high kbd {
    background: var(--high-bg);
  }
  .choice.high:hover {
    border-color: var(--high);
    background: var(--high-bg);
  }
  .undo {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 12px;
    color: var(--muted);
    padding: 4px 8px;
    border-radius: 6px;
  }
  .undo:hover:not(:disabled) {
    color: var(--text);
    background: var(--card);
  }
  .undo:disabled {
    visibility: hidden;
  }

  .summary {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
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
  .move .arrow {
    color: var(--faint);
    opacity: 0;
    transition: opacity 0.18s ease;
  }
  @media (prefers-reduced-motion: reduce) {
    .choice,
    .meter i {
      transition: none;
    }
    .choice:hover {
      transform: none;
    }
  }
  .move:hover .arrow {
    opacity: 1;
  }
  .after {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-top: 12px;
    font-size: 12px;
    color: var(--muted);
  }
  .after .btn {
    margin-left: auto;
  }
  .warn {
    color: var(--high);
  }
</style>
