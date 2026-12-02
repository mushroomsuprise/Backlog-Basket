<script lang="ts">
  import { app } from "../lib/store.svelte";
  import type { Category } from "../lib/types";
  import Icon from "./Icon.svelte";

  let {
    category,
    placeholder = "Add a game…",
    autofocus = false,
  }: { category: Category; placeholder?: string; autofocus?: boolean } = $props();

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
</script>

<form class="addrow" onsubmit={submit}>
  <input
    bind:this={input}
    bind:value
    oninput={() => (error = null)}
    {placeholder}
    maxlength="120"
    aria-label={placeholder}
  />
  <button class="add" type="submit" disabled={!value.trim()} aria-label="Add game"><Icon name="plus" /></button>
</form>
{#if error}<div class="error">{error}</div>{/if}
