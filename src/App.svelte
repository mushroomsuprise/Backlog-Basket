<script lang="ts">
  import { onMount, untrack } from "svelte";
  import Panel from "./components/panel/Panel.svelte";
  import Wizard from "./components/wizard/Wizard.svelte";
  import { applyHotkeys, hotkeys, setHotkeyHandler } from "./lib/hotkeys.svelte";
  import { app } from "./lib/store.svelte";
  import { applyWindowPrefs, fitWindow } from "./lib/window";

  onMount(() => {
    setHotkeyHandler((gameId) => app.advanceFromHotkey(gameId));
    void app.load();
  });

  // Keep OS-level shortcuts in step with active games, their goals and the recorder.
  $effect(() => {
    if (!app.loaded) return;
    void hotkeys.paused; // re-run when a recorder starts/stops listening
    applyHotkeys(app.data.setupComplete ? app.hotkeyTargets : new Map());
  });

  const mode = $derived(app.data.setupComplete ? "panel" : "wizard");

  $effect(() => {
    if (!app.loaded) return;
    // Untracked: toggling a pref must not re-run fitWindow (app.setPref applies it).
    const prefs = untrack(() => $state.snapshot(app.prefs));
    void fitWindow(mode).then(() => applyWindowPrefs(prefs));
  });
</script>

{#if app.loaded}
  {#if mode === "wizard"}
    <Wizard />
  {:else}
    <Panel />
  {/if}
{/if}
