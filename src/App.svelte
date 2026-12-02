<script lang="ts">
  import { onMount } from "svelte";
  import Panel from "./components/panel/Panel.svelte";
  import Wizard from "./components/wizard/Wizard.svelte";
  import { app } from "./lib/store.svelte";
  import { fitWindow } from "./lib/window";

  onMount(() => {
    void app.load();
  });

  const mode = $derived(app.data.setupComplete ? "panel" : "wizard");

  $effect(() => {
    if (app.loaded) void fitWindow(mode);
  });
</script>

{#if app.loaded}
  {#if mode === "wizard"}
    <Wizard />
  {:else}
    <Panel />
  {/if}
{/if}
