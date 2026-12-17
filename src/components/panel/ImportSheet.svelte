<script lang="ts">
  import { pickBackup, type Backup } from "../../lib/backup";
  import { app } from "../../lib/store.svelte";
  import Icon from "../Icon.svelte";
  import Sheet from "./Sheet.svelte";

  let { onclose, replacing = false }: { onclose: () => void; replacing?: boolean } = $props();

  let backup = $state<Backup | null>(null);
  let busy = $state(false);
  let error = $state<string | null>(null);

  const summary = $derived.by(() => {
    if (!backup) return null;
    const games = backup.data.games;
    const done = games.filter((g) => g.completedAt !== null).length;
    const when = backup.exportedAt ? ` · saved ${new Date(backup.exportedAt).toLocaleDateString()}` : "";
    const who = backup.data.twitchUsername ? `${backup.data.twitchUsername} · ` : "";
    return `${who}${games.length - done} in basket, ${done} completed${when}`;
  });

  async function choose() {
    if (busy) return;
    busy = true;
    error = null;
    try {
      const picked = await pickBackup();
      if (picked) backup = picked;
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }

  async function load() {
    if (!backup || busy) return;
    busy = true;
    error = null;
    try {
      await app.importBackup(backup);
      onclose();
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }
</script>

<Sheet title="Import a backup" {onclose}>
  {#snippet note()}Load a backup file exported from Backlog Basket on this or another computer.{/snippet}
  <div class="row">
    <span class="txt">
      {#if summary}<b>Backup ready</b><span>{summary}</span>{:else}<span>No file chosen.</span>{/if}
    </span>
    <button class="btn ghost sm" disabled={busy} onclick={choose}><Icon name="upload" />Choose file…</button>
  </div>
  {#if replacing}
    <p class="hint">This replaces the basket on this computer. Export a backup first if you might want it back.</p>
  {/if}
  {#if error}<p class="err" role="alert">{error}</p>{/if}
  {#snippet actions()}
    <button class="btn ghost" onclick={onclose}>Cancel</button>
    <button class="btn primary" disabled={!backup || busy} onclick={load}>
      {replacing ? "Replace basket" : "Import"}
    </button>
  {/snippet}
</Sheet>

<style>
  .row {
    display: flex;
    align-items: center;
    gap: 10px;
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 9px 10px 9px 12px;
    min-height: 42px;
  }
  .txt {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    font-size: 12px;
    color: var(--muted);
  }
  .txt b {
    color: var(--text);
    font-size: 13px;
    font-weight: 600;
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
