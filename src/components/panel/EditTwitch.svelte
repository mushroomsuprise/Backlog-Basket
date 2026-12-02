<script lang="ts">
  import { cleanTwitchInput, isValidTwitch } from "../../lib/logic";
  import { app } from "../../lib/store.svelte";
  import TwitchField from "../TwitchField.svelte";
  import Sheet from "./Sheet.svelte";

  let { onclose }: { onclose: () => void } = $props();

  let value = $state(app.data.twitchUsername);
  const valid = $derived(isValidTwitch(cleanTwitchInput(value)));

  function save() {
    if (!valid) return;
    app.setTwitchUsername(cleanTwitchInput(value));
    onclose();
  }
</script>

<Sheet title="Twitch channel" {onclose}>
  {#snippet note()}Your goals sync under this name.{/snippet}
  <TwitchField bind:value autofocus onenter={save} />
  {#snippet actions()}
    <button class="btn ghost" onclick={onclose}>Cancel</button>
    <button class="btn primary" disabled={!valid} onclick={save}>Save</button>
  {/snippet}
</Sheet>
