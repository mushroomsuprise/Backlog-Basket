<script lang="ts">
  import { fade } from "svelte/transition";
  import { canUndo, goalFootline, goalProgress, progressLabel } from "../../lib/logic";
  import { app } from "../../lib/store.svelte";
  import type { Game } from "../../lib/types";
  import { formatAccel } from "../../lib/shortcuts";
  import Icon from "../Icon.svelte";
  import Keys from "../Keys.svelte";

  let {
    game,
    slot,
    onedit,
    onchange,
  }: {
    game: Game | null;
    slot: number;
    onedit: () => void;
    onchange: () => void;
  } = $props();

  let menuOpen = $state(false);
  let flashing = $state(false);

  const shortcut = $derived(game?.goal ? app.shortcutFor(game.id) : null);

  // Flash the card when a global shortcut advances this goal (feedback while the game has focus).
  let flashTimer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    const p = app.pulse;
    if (!p || p.gameId !== game?.id) return;
    flashing = false;
    requestAnimationFrame(() => (flashing = true));
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => (flashing = false), 700);
  });
  let menuUp = $state(false);
  let menuWrap = $state<HTMLDivElement>();

  const p = $derived(game ? goalProgress(game.goal) : null);
  const met = $derived(p?.percent === 100);
  const foot = $derived(game?.goal ? goalFootline(game.goal) : null);
  const celebrate = $derived(!game && app.lastCompleted?.slot === slot ? app.lastCompleted.title : null);
  // The auto-pick setting just put this game here after another one was completed.
  const autoPickedAfter = $derived(
    game && app.lastCompleted?.slot === slot && app.lastCompleted.autoPicked === game.id
      ? app.lastCompleted.title
      : null,
  );

  function menu(action: () => void) {
    menuOpen = false;
    action();
  }
</script>

<svelte:window
  onclick={(e) => {
    if (menuOpen && !menuWrap?.contains(e.target as Node)) menuOpen = false;
  }}
  onkeydown={(e) => e.key === "Escape" && (menuOpen = false)}
/>

{#if !game}
  <div class="goal empty">
    {#if celebrate}
      <div class="msg"><Icon name="party" /> <b>{celebrate}</b> completed! Pick your next game.</div>
    {:else}
      <div class="msg">Slot {slot + 1} is empty.</div>
    {/if}
    <button class="btn sm primary" onclick={onchange}>Choose next game</button>
  </div>
{:else}
  <article class="goal" class:complete={met} class:flash={flashing}>
    {#if autoPickedAfter}
      <div class="autopick">
        <Icon name="party" />
        <span class="grow"><b>{autoPickedAfter}</b> completed! Picked <b>{game.title}</b> at random.</span>
        <button class="link" onclick={onchange}>Choose instead</button>
        <button class="x" aria-label="Dismiss" onclick={() => app.dismissCompleted()}><Icon name="x" size={12} /></button>
      </div>
    {/if}
    <div class="main">
      <div class="row1">
        <div class="name" title={game.title}>{game.title}</div>
        {#if p}<div class="pct">{p.percent}<small>%</small></div>{/if}
      </div>
      <div class="meta">
        <span class="pill {game.category}">{game.category === "low" ? "Low" : "High"}</span>
        {#if game.goal}
          <span class="pill">{progressLabel(game.goal)}</span>
          {#if met}<span class="pill done"><Icon name="trophy" size={12} />Goal met</span>{/if}
          {#if game.goal.title}<span class="goaltitle" title={game.goal.title}>{game.goal.title}</span>{/if}
        {/if}
      </div>
      {#if p}
        <div class="bar" role="progressbar" aria-valuenow={p.percent} aria-valuemin={0} aria-valuemax={100}>
          <i style="width:{p.percent}%"></i>
        </div>
      {/if}
    </div>

    <div class="foot">
      <div class="txt">
        {#if met}
          <Icon name="trophy" /><span>{game.goal?.kind === "counter" ? "Target reached" : "All steps done"}</span>
        {:else if foot}
          <Icon name={game.goal?.kind === "counter" ? "hash" : "flag"} />
          <span>{#if foot.label}<em>{foot.label}&nbsp;</em>{/if}{foot.value}</span>
        {:else}
          <Icon name="flag" /><span class="muted">No goal set yet</span>
        {/if}
      </div>
      {#if met}
        <button class="btn sm green" onclick={() => app.complete(slot)}><Icon name="check" />Mark complete</button>
      {:else if game.goal}
        {#if shortcut}<Keys accel={shortcut} small />{/if}
        <button
          class="btn sm outline"
          title={shortcut ? `Shortcut: ${formatAccel(shortcut)}` : undefined}
          onclick={() => app.advance(game.id)}
        >
          {#if game.goal.kind === "counter"}+1{:else}<Icon name="check" />Step done{/if}
        </button>
      {:else}
        <button class="btn sm outline" onclick={onedit}><Icon name="plus" />Set goal</button>
      {/if}
      <div class="menuwrap" bind:this={menuWrap}>
        <button
          class="iconbtn"
          class:on={menuOpen}
          aria-label="Goal options"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onclick={(e) => {
            // Open upward when there isn't room below (e.g. the last card).
            menuUp = e.currentTarget.getBoundingClientRect().bottom + 190 > window.innerHeight;
            menuOpen = !menuOpen;
          }}><Icon name="gear" /></button
        >
        {#if menuOpen}
          <div class="menu" class:up={menuUp} role="menu" transition:fade={{ duration: 80 }}>
            <button role="menuitem" onclick={() => menu(onedit)}>
              <Icon name="edit" />{game.goal ? "Edit goal & steps" : "Set a goal"}
            </button>
            <button role="menuitem" disabled={!canUndo(game.goal)} onclick={() => menu(() => app.undo(game.id))}>
              <Icon name="undo" />Undo last step
            </button>
            <button role="menuitem" onclick={() => menu(onchange)}><Icon name="swap" />Change game</button>
            <hr />
            <button role="menuitem" class="g" onclick={() => menu(() => app.complete(slot))}>
              <Icon name="trophy" />Mark game complete
            </button>
          </div>
        {/if}
      </div>
    </div>
  </article>
{/if}

<style>
  .goal {
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 12px;
    transition: border-color 0.2s;
  }
  .main {
    padding: 12px 14px;
  }
  .autopick {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 7px 10px 7px 14px;
    font-size: 12px;
    color: var(--muted);
    background: var(--accent-bg);
    border-bottom: 1px solid var(--line);
    border-radius: 12px 12px 0 0;
  }
  .autopick :global(svg) {
    color: var(--accent2);
  }
  .autopick .grow {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .autopick b {
    color: var(--text);
    font-weight: 600;
  }
  .autopick .link {
    flex: none;
    color: var(--accent2);
    font-weight: 600;
    font-size: 12px;
  }
  .autopick .link:hover {
    text-decoration: underline;
  }
  .autopick .x {
    flex: none;
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    border-radius: 5px;
    color: var(--faint);
  }
  .autopick .x:hover {
    color: var(--text);
    background: var(--line);
  }
  .row1 {
    display: flex;
    align-items: flex-start;
    gap: 10px;
  }
  .name {
    font-weight: 650;
    font-size: 15px;
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .pct {
    font-size: 22px;
    font-weight: 700;
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }
  .pct small {
    font-size: 11px;
    color: var(--muted);
    font-weight: 600;
    margin-left: 1px;
  }
  .meta {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 7px;
    min-width: 0;
  }
  .goaltitle {
    font-size: 12px;
    color: var(--muted);
    margin-left: 2px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }
  .bar {
    height: 5px;
    background: var(--line);
    border-radius: 5px;
    margin-top: 11px;
    overflow: hidden;
  }
  .bar i {
    display: block;
    height: 100%;
    background: var(--accent);
    border-radius: 5px;
    transition:
      width 0.3s ease,
      background 0.2s;
  }
  .foot {
    display: flex;
    align-items: center;
    gap: 8px;
    border-top: 1px solid var(--line);
    padding: 7px 10px 7px 14px;
    background: #18171d;
    border-radius: 0 0 12px 12px;
    font-size: 12px;
    font-weight: 600;
    min-height: 44px;
  }
  .txt {
    display: flex;
    align-items: center;
    gap: 7px;
    flex: 1;
    min-width: 0;
    color: #d6d4df;
  }
  .txt span {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .txt :global(svg) {
    color: var(--faint);
  }
  .txt em {
    font-style: normal;
    color: var(--faint);
    font-weight: 500;
  }
  .txt .muted {
    color: var(--faint);
    font-weight: 500;
  }
  .complete {
    border-color: var(--green-line);
  }
  .flash {
    animation: flash 0.7s ease-out;
  }
  @keyframes flash {
    0% {
      border-color: var(--accent);
      box-shadow: 0 0 0 3px rgba(139, 92, 246, 0.45);
    }
    100% {
      box-shadow: 0 0 0 3px rgba(139, 92, 246, 0);
    }
  }
  .complete .bar i {
    background: var(--green);
  }
  .complete .foot {
    background: rgba(61, 220, 132, 0.05);
  }

  .menuwrap {
    position: relative;
  }
  .menu {
    position: absolute;
    right: -4px;
    top: calc(100% + 6px);
    width: 196px;
    background: #22212a;
    border: 1px solid var(--line2);
    border-radius: 10px;
    padding: 5px;
    box-shadow: 0 18px 40px rgba(0, 0, 0, 0.5);
    z-index: 10;
  }
  .menu.up {
    top: auto;
    bottom: calc(100% + 6px);
  }
  .menu button {
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 8px 9px;
    border-radius: 7px;
    font-weight: 500;
    width: 100%;
    text-align: left;
  }
  .menu button:hover:not(:disabled) {
    background: var(--card2);
  }
  .menu button:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .menu button :global(svg) {
    color: var(--muted);
  }
  .menu hr {
    border: 0;
    border-top: 1px solid var(--line);
    margin: 4px 2px;
  }
  .menu .g,
  .menu .g :global(svg) {
    color: var(--green);
  }

  .empty {
    border-style: dashed;
    background: transparent;
    text-align: center;
    padding: 18px 14px;
  }
  .empty .msg {
    color: var(--muted);
    margin-bottom: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
  }
  .empty .msg b {
    color: var(--green);
  }
  .empty .msg :global(svg) {
    color: var(--green);
  }
</style>
