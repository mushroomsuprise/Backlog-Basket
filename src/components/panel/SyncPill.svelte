<script lang="ts" module>
  import type { SyncStatus } from "../../lib/sync";

  const LABELS = {
    off: { text: "Offline", tone: "muted", tip: "Your basket is saved on this computer only." },
    connecting: { text: "Connecting", tone: "accent", tip: "Connecting to 4-8Live…" },
    syncing: { text: "Uploading", tone: "accent", tip: "Sending your games to 4-8Live…" },
    synced: { text: "Connected", tone: "green", tip: "Connected to 4-8Live. Your current and completed games are shared." },
    "no-network": { text: "No internet", tone: "amber", tip: "Changes are saved on this computer and will upload when you're back online." },
    error: { text: "Upload error", tone: "red", tip: "" },
    deleting: { text: "Deleting", tone: "accent", tip: "Disconnected. Deleting your data from 4-8Live…" },
    "delete-waiting": { text: "Delete pending", tone: "amber", tip: "Disconnected. Your data isn't deleted from 4-8Live yet; the app will keep trying." },
  } as const;

  /** One-line explanation of a sync status. */
  export function syncTip(status: SyncStatus, error: string | null): string {
    if (status === "delete-waiting") return `${LABELS[status].tip} ${error ?? ""}`.trim();
    return status === "error" ? `Retrying soon. ${error ?? ""}`.trim() : LABELS[status].tip;
  }
</script>

<script lang="ts">
  import { app } from "../../lib/store.svelte";

  const l = $derived(LABELS[app.syncStatus]);
  const tip = $derived(syncTip(app.syncStatus, app.syncError));
</script>

<span class="sync {l.tone}" title={tip}><i></i>{l.text}</span>

<style>
  .sync {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 11px;
    font-weight: 600;
    padding: 2px 9px;
    border-radius: 999px;
    border: 1px solid;
    white-space: nowrap;
    flex: none;
  }
  i {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: currentColor;
  }
  .green {
    color: var(--green);
    border-color: var(--green-line);
  }
  .accent {
    color: var(--accent2);
    border-color: rgba(139, 92, 246, 0.45);
  }
  .accent i {
    animation: pulse 1s ease-in-out infinite alternate;
  }
  .amber {
    color: var(--high);
    border-color: rgba(245, 158, 11, 0.4);
  }
  .red {
    color: var(--danger);
    border-color: rgba(248, 113, 113, 0.4);
  }
  .muted {
    color: var(--muted);
    border-color: var(--line2);
  }
  @keyframes pulse {
    to {
      opacity: 0.3;
    }
  }
</style>
