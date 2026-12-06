<script lang="ts">
  import { hotkeys } from "../lib/hotkeys.svelte";
  import { accelFromEvent } from "../lib/shortcuts";
  import Icon from "./Icon.svelte";
  import Keys from "./Keys.svelte";

  let {
    value,
    onchange,
    label = "Keyboard shortcut",
  }: {
    value: string | null;
    /** Return an error message to reject the shortcut, or null to accept it. */
    onchange: (accel: string | null) => string | null;
    label?: string;
  } = $props();

  let recording = $state(false);
  let error = $state<string | null>(null);
  let btn = $state<HTMLButtonElement>();

  const registerError = $derived(value && !recording ? hotkeys.errors[value] : undefined);

  function start() {
    error = null;
    recording = true;
    hotkeys.paused = true; // so pressing an existing combo doesn't trigger it
  }

  function stop() {
    if (!recording) return;
    recording = false;
    hotkeys.paused = false;
  }

  // Never leave shortcuts paused if this unmounts mid-recording.
  $effect(() => () => {
    if (recording) hotkeys.paused = false;
  });

  function onkeydown(e: KeyboardEvent) {
    if (!recording) return;
    e.preventDefault();
    e.stopPropagation(); // keep Escape from closing the sheet
    const plain = !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey;
    if (e.key === "Escape" && plain) return stop();
    if ((e.key === "Backspace" || e.key === "Delete") && plain) {
      error = onchange(null);
      return stop();
    }
    const got = accelFromEvent(e);
    if (got === null) return; // only modifiers so far
    if ("error" in got) {
      error = got.error;
      return;
    }
    error = onchange(got.accel);
    if (!error) stop();
  }

  function clear() {
    error = onchange(null);
    btn?.focus();
  }
</script>

<div class="rec">
  <button
    bind:this={btn}
    class="field"
    class:recording
    aria-label="{label}: {recording ? 'press keys' : value ? 'change' : 'not set'}"
    onclick={() => (recording ? stop() : start())}
    {onkeydown}
    onblur={stop}
  >
    {#if recording}
      <span class="listening"><i></i>Press a key combo…</span>
      <span class="hint">Esc to cancel</span>
    {:else if value}
      <Keys accel={value} />
    {:else}
      <span class="unset">Click to set</span>
    {/if}
  </button>
  {#if value && !recording}
    <button class="clear" aria-label="Clear shortcut" title="Clear shortcut" onclick={clear}><Icon name="x" /></button>
  {/if}
</div>
{#if error}<div class="error" role="alert">{error}</div>{/if}
{#if registerError}<div class="error" role="alert">{registerError}</div>{/if}

<style>
  .rec {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .field {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-height: 36px;
    padding: 6px 10px;
    background: var(--bg);
    border: 1px solid var(--line);
    border-radius: 8px;
    text-align: left;
    transition:
      border-color 0.12s,
      box-shadow 0.12s;
  }
  .field:hover {
    border-color: var(--line2);
  }
  .field.recording {
    border-color: var(--accent);
    box-shadow: var(--focus-ring);
  }
  .unset {
    color: var(--faint);
  }
  .listening {
    display: flex;
    align-items: center;
    gap: 7px;
    color: var(--accent2);
    font-weight: 600;
  }
  .listening i {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--accent);
    animation: blink 0.9s ease-in-out infinite alternate;
  }
  .hint {
    font-size: 11px;
    color: var(--faint);
  }
  .clear {
    width: 28px;
    height: 28px;
    border-radius: 7px;
    display: grid;
    place-items: center;
    color: var(--faint);
    flex: none;
  }
  .clear:hover {
    color: var(--text);
    background: var(--card2);
  }
  @keyframes blink {
    to {
      opacity: 0.25;
    }
  }
</style>
