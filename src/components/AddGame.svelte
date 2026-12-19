<script lang="ts">
  import { app } from "../lib/store.svelte";
  import type { Category } from "../lib/types";
  import Icon from "./Icon.svelte";

  let {
    category,
    placeholder = "Add a game…",
    autofocus = false,
  }: {
    /** null adds the game unsorted (setup sorts it into low/high afterwards). */
    category: Category | null;
    placeholder?: string;
    autofocus?: boolean;
  } = $props();

  let value = $state("");
  let error = $state<string | null>(null);
  let input: HTMLInputElement;

  $effect(() => {
    if (autofocus) input.focus();
  });

  function submit(e: SubmitEvent) {
    e.preventDefault();
    error = app.addGame(value, category);
    if (!error) value = "";
    input.focus();
  }

  /** Pasting a multi-line list (one game per line) adds every line at once. */
  function paste(e: ClipboardEvent) {
    const text = e.clipboardData?.getData("text") ?? "";
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim())
      .filter(Boolean);
    if (lines.length < 2) return;
    e.preventDefault();
    const skipped = lines.filter((l) => app.addGame(l, category) !== null).length;
    const added = lines.length - skipped;
    error = skipped
      ? `Added ${added} game${added === 1 ? "" : "s"}; skipped ${skipped} already in your list or too long.`
      : null;
    value = "";
  }
</script>

<form class="addrow" onsubmit={submit}>
  <input
    bind:this={input}
    bind:value
    oninput={() => (error = null)}
    onpaste={paste}
    {placeholder}
    maxlength="120"
    aria-label={placeholder}
  />
  <button class="add" type="submit" disabled={!value.trim()} aria-label="Add game"><Icon name="plus" /></button>
</form>
{#if error}<div class="error">{error}</div>{/if}
