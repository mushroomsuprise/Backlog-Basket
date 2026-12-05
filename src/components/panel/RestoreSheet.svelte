<script lang="ts">
  import { app } from "../../lib/store.svelte";
  import { normalizeCode } from "../../lib/sync";
  import Sheet from "./Sheet.svelte";

  let { onclose, replacing = false }: { onclose: () => void; replacing?: boolean } = $props();

  let value = $state("");
  let busy = $state(false);
  let error = $state<string | null>(null);
  let input = $state<HTMLInputElement>();

  const valid = $derived(normalizeCode(value) !== null);

  $effect(() => input?.focus());

  async function restore() {
    if (!valid || busy) return;
    busy = true;
    error = null;
    try {
      await app.restore(value);
      onclose();
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }
</script>

<Sheet title="Restore your basket" {onclose}>
  {#snippet note()}Enter the recovery code from your other install.{/snippet}
  <input
    bind:this={input}
    bind:value
    class="code"
    type="text"
    placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"
    maxlength="40"
    autocomplete="off"
    autocapitalize="characters"
    spellcheck="false"
    aria-label="Recovery code"
    onkeydown={(e) => e.key === "Enter" && restore()}
  />
  {#if replacing}
    <p class="hint">
      This replaces the basket on this computer. If you might want it back, save its recovery code first.
    </p>
  {/if}
  {#if error}<p class="err" role="alert">{error}</p>{/if}
  {#snippet actions()}
    <button class="btn ghost" onclick={onclose}>Cancel</button>
    <button class="btn primary" disabled={!valid || busy} onclick={restore}>
      {busy ? "Restoring…" : "Restore"}
    </button>
  {/snippet}
</Sheet>

<style>
  .code {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .hint {
    font-size: 12px;
    color: var(--muted);
    margin-top: 10px;
  }
  .err {
    font-size: 12px;
    color: var(--danger);
    margin-top: 10px;
  }
</style>
