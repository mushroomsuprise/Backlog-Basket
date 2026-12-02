<script lang="ts">
  import { app } from "../../lib/store.svelte";
  import type { Game } from "../../lib/types";
  import Icon from "../Icon.svelte";
  import TwitchField from "../TwitchField.svelte";

  let { value = $bindable(), picks }: { value: string; picks: string[] } = $props();

  const games = $derived(picks.map((id) => app.byId(id)).filter((g): g is Game => !!g));
</script>

<div class="label"><Icon name="flag" />Step 3 of 3</div>
<h2 style="margin-top:6px">Your Twitch channel</h2>
<p class="sub">Your goals sync under this name so your stream and chat can follow along.</p>

<div class="field"><TwitchField bind:value autofocus /></div>

<div class="recap">
  <div class="label"><Icon name="target" />Your three games</div>
  <div class="row">
    {#each games as g (g.id)}
      <div class="mini">
        <span class="pill {g.category}">{g.category === "low" ? "Low" : "High"}</span>
        <div class="n">{g.title}</div>
      </div>
    {/each}
  </div>
</div>

<style>
  .field {
    margin-top: 22px;
    max-width: 380px;
  }
  .recap {
    margin-top: 26px;
  }
  .row {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 10px;
    margin-top: 10px;
  }
  .mini {
    background: var(--page);
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 10px 12px;
    min-width: 0;
  }
  .n {
    font-weight: 600;
    margin-top: 7px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
