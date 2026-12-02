<script lang="ts">
  import type { Snippet } from "svelte";
  import { fade, fly } from "svelte/transition";

  let {
    title,
    note,
    onclose,
    children,
    actions,
  }: {
    title: string;
    note?: Snippet;
    onclose: () => void;
    children: Snippet;
    actions?: Snippet;
  } = $props();
</script>

<svelte:window onkeydown={(e) => e.key === "Escape" && onclose()} />

<div class="scrim" transition:fade={{ duration: 120 }} onclick={onclose} role="presentation">
  <div
    class="sheet"
    role="dialog"
    aria-modal="true"
    aria-label={title}
    tabindex="-1"
    transition:fly={{ y: 40, duration: 160 }}
    onclick={(e) => e.stopPropagation()}
    onkeydown={(e) => e.stopPropagation()}
  >
    <div class="grab"></div>
    <h3>{title}</h3>
    {#if note}<div class="note">{@render note()}</div>{/if}
    <div class="body">{@render children()}</div>
    {#if actions}<div class="actions">{@render actions()}</div>{/if}
  </div>
</div>

<style>
  .scrim {
    position: fixed;
    inset: 0;
    background: rgba(4, 3, 8, 0.62);
    display: flex;
    align-items: flex-end;
    z-index: 20;
  }
  .sheet {
    background: var(--page);
    border-top: 1px solid var(--line2);
    border-radius: 16px 16px 0 0;
    width: 100%;
    padding: 16px;
    max-height: 90%;
    display: flex;
    flex-direction: column;
    outline: none;
  }
  .grab {
    width: 36px;
    height: 4px;
    border-radius: 4px;
    background: var(--line2);
    margin: 0 auto 12px;
    flex: none;
  }
  h3 {
    font-size: 15px;
    margin-bottom: 2px;
  }
  .note {
    font-size: 12px;
    color: var(--muted);
    margin-bottom: 12px;
  }
  .body {
    overflow: auto;
    min-height: 0;
    flex: 1;
    margin: 0 -4px;
    padding: 0 4px 2px;
  }
  .actions {
    display: flex;
    gap: 8px;
    margin-top: 14px;
    flex: none;
  }
  .actions :global(.btn) {
    flex: 1;
  }
</style>
