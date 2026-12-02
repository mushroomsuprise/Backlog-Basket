<script lang="ts">
  import { cleanTwitchInput, isValidTwitch } from "../lib/logic";
  import TwitchGlyph from "./TwitchGlyph.svelte";

  let {
    value = $bindable(),
    autofocus = false,
    onenter,
  }: { value: string; autofocus?: boolean; onenter?: () => void } = $props();

  let input: HTMLInputElement;
  let touched = $state(false);

  $effect(() => {
    if (autofocus) input.focus();
  });

  const cleaned = $derived(cleanTwitchInput(value));
  const invalid = $derived(touched && cleaned.length > 0 && !isValidTwitch(cleaned));
</script>

<label class="lbl" for="twitch-username">Twitch username</label>
<div class="userfield" class:invalid>
  <TwitchGlyph size={16} />
  <input
    id="twitch-username"
    bind:this={input}
    bind:value
    onblur={() => {
      touched = true;
      value = cleaned;
    }}
    onkeydown={(e) => {
      if (e.key === "Enter" && isValidTwitch(cleaned)) onenter?.();
    }}
    placeholder="your_username"
    maxlength="40"
    autocomplete="off"
    autocapitalize="off"
    spellcheck="false"
  />
</div>
<div class="help" class:bad={invalid}>4–25 characters: letters, numbers and underscores.</div>

<style>
  .lbl {
    display: block;
    font-size: 12px;
    font-weight: 600;
    color: var(--muted);
    margin-bottom: 6px;
  }
  .userfield {
    display: flex;
    align-items: center;
    gap: 9px;
    background: var(--bg);
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 0 11px;
    transition:
      border-color 0.12s,
      box-shadow 0.12s;
  }
  .userfield:focus-within {
    border-color: var(--accent);
    box-shadow: var(--focus-ring);
  }
  .userfield.invalid {
    border-color: var(--danger);
  }
  .userfield input {
    border: 0;
    box-shadow: none;
    background: transparent;
    padding: 10px 0;
    font-size: 14px;
  }
  .help {
    font-size: 12px;
    color: var(--faint);
    margin-top: 6px;
  }
  .help.bad {
    color: var(--danger);
  }
</style>
