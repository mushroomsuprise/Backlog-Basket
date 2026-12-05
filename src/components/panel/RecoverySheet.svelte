<script lang="ts">
  import { app } from "../../lib/store.svelte";
  import { recoveryCode } from "../../lib/sync";
  import Icon from "../Icon.svelte";
  import Sheet from "./Sheet.svelte";

  let { onclose, onrestore }: { onclose: () => void; onrestore: () => void } = $props();

  let code = $state<string | null>(null);
  let error = $state<string | null>(null);
  // Hidden by default: the panel may be on stream.
  let revealed = $state(false);
  let copied = $state(false);
  let copyHint = $state<string | null>(null);

  $effect(() => {
    recoveryCode()
      .then((c) => (code = c))
      .catch((e) => (error = e instanceof Error ? e.message : String(e)));
  });

  const shown = $derived(code ? (revealed ? code : code.replace(/[^-]/g, "•")) : "…");

  async function copy() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      copied = true;
      copyHint = null;
      setTimeout(() => (copied = false), 1800);
    } catch {
      revealed = true;
      copyHint = "Couldn't copy automatically. Select the code and copy it.";
    }
  }

  function saved() {
    app.markCodeSaved();
    onclose();
  }
</script>

<Sheet title="Recovery code" {onclose}>
  {#snippet note()}
    Save this somewhere safe, like a password manager. It's the only way to get your basket back on a new computer or
    after reinstalling.
  {/snippet}
  {#if error}
    <p class="err" role="alert">{error}</p>
  {:else}
    <div class="row">
      <input class="code" type="text" readonly value={shown} aria-label="Recovery code" onfocus={(e) => revealed && e.currentTarget.select()} />
      <button class="btn ghost sm" onclick={() => (revealed = !revealed)}>{revealed ? "Hide" : "Show"}</button>
      <button class="btn outline sm" disabled={!code} onclick={copy}><Icon name="copy" />{copied ? "Copied" : "Copy"}</button>
    </div>
    {#if copyHint}<p class="hint">{copyHint}</p>{/if}
    <p class="hint warn">Anyone with this code can see and change your basket. Keep it off stream.</p>
    <button class="btn ghost sm other" onclick={onrestore}>Restore a different basket…</button>
  {/if}
  {#snippet actions()}
    {#if app.data.codeSaved}
      <button class="btn primary" onclick={onclose}>Done</button>
    {:else}
      <button class="btn ghost" onclick={onclose}>Later</button>
      <button class="btn primary" disabled={!code} onclick={saved}><Icon name="check" />I've saved it</button>
    {/if}
  {/snippet}
</Sheet>

<style>
  .row {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .code {
    flex: 1;
    min-width: 0;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    letter-spacing: 0.06em;
  }
  .hint {
    font-size: 12px;
    color: var(--muted);
    margin-top: 10px;
  }
  .warn {
    color: var(--high);
  }
  .err {
    font-size: 12px;
    color: var(--danger);
  }
  .other {
    margin-top: 12px;
  }
</style>
