<script lang="ts">
  import { cleanTwitchInput, isValidTwitch } from "../../lib/logic";
  import { app } from "../../lib/store.svelte";
  import TwitchField from "../TwitchField.svelte";
  import Sheet from "./Sheet.svelte";

  let {
    onclose,
    connect = false,
  }: {
    onclose: () => void;
    /** Opened by turning on 4-8Live without a name yet: saving also connects. */
    connect?: boolean;
  } = $props();

  let value = $state(app.data.twitchUsername);
  const valid = $derived(isValidTwitch(cleanTwitchInput(value)));

  function save() {
    if (!valid) return;
    const name = cleanTwitchInput(value);
    if (connect) app.connectLive(name);
    else app.setTwitchUsername(name);
    onclose();
  }
</script>

<Sheet title={connect ? "Connect to 4-8Live" : "Twitch channel"} {onclose}>
  {#snippet note()}
    {connect
      ? "Enter your Twitch username. Your games and progress show up on 4-8Live under this name."
      : "Your games and progress show up on 4-8Live under this name."}
  {/snippet}
  <TwitchField bind:value autofocus onenter={save} />
  {#snippet actions()}
    <button class="btn ghost" onclick={onclose}>Cancel</button>
    <button class="btn primary" disabled={!valid} onclick={save}>{connect ? "Connect" : "Save"}</button>
  {/snippet}
</Sheet>
