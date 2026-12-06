<script lang="ts">
  import { onMount, untrack } from "svelte";
  import Panel from "./components/panel/Panel.svelte";
  import Wizard from "./components/wizard/Wizard.svelte";
  import { app } from "./lib/store.svelte";
  import { applyWindowPrefs, fitWindow } from "./lib/window";

  onMount(() => {
    void app.load();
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
