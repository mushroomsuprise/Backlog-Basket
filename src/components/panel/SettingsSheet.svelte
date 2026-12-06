<script lang="ts">
  import { app } from "../../lib/store.svelte";
  import { syncConfigured } from "../../lib/sync";
  import { supportsAllWorkspaces } from "../../lib/window";
  import Icon from "../Icon.svelte";
  import TwitchGlyph from "../TwitchGlyph.svelte";
  import Sheet from "./Sheet.svelte";
  import SyncPill, { syncTip } from "./SyncPill.svelte";

  let {
    onclose,
    ontwitch,
    onrecovery,
  }: {
    onclose: () => void;
    ontwitch: () => void;
    onrecovery: () => void;
  } = $props();
</script>

{#snippet toggle(checked: boolean, label: string, hint: string, onchange: (v: boolean) => void)}
  <label class="row toggle-row">
    <span class="txt"><b>{label}</b><span>{hint}</span></span>
    <input type="checkbox" class="switch" {checked} onchange={(e) => onchange(e.currentTarget.checked)} />
  </label>
{/snippet}

<Sheet title="Settings" {onclose}>
  <div class="flab">Sync</div>
  <div class="row">
    <span class="txt"><span>{syncTip(app.syncStatus, app.syncError)}</span></span>
    <SyncPill />
  </div>

  <div class="flab gap">Twitch</div>
  <div class="row">
    <span class="txt name"><TwitchGlyph size={14} /><b>{app.data.twitchUsername}</b></span>
    <button class="btn ghost sm" onclick={ontwitch}><Icon name="edit" />Edit</button>
  </div>

  <div class="flab gap">Window</div>
  <div class="group">
    {@render toggle(
      app.prefs.alwaysOnTop,
      "Always on top",
      "Keep the panel above other windows.",
      (v) => app.setPref("alwaysOnTop", v),
    )}
    {#if supportsAllWorkspaces}
      {@render toggle(
        app.prefs.allWorkspaces,
        "Show on all desktops",
        "Follow you to every desktop and full-screen Space.",
        (v) => app.setPref("allWorkspaces", v),
      )}
    {/if}
  </div>
  <p class="note">Games in exclusive full-screen mode draw over every window. Use borderless/windowed mode to keep the panel visible.</p>

  {#if syncConfigured}
    <div class="flab gap">Recovery code</div>
    {#if !app.data.codeSaved}
      <button class="nudge" onclick={onrecovery}>
        <Icon name="key" size={16} />
        <span><b>Save your recovery code</b>It's how you get your basket back on a new computer.</span>
      </button>
    {/if}
    <div class="row">
      <span class="txt"><span>Restore your basket on a new computer or after reinstalling.</span></span>
      <button class="btn ghost sm" onclick={onrecovery}><Icon name="key" />View code</button>
    </div>
  {/if}

  {#snippet actions()}
    <button class="btn primary" onclick={onclose}>Done</button>
  {/snippet}
</Sheet>

<style>
  .gap {
    margin-top: 14px;
  }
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
  .group {
    display: flex;
    flex-direction: column;
    gap: 6px;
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
  .txt.name {
    flex-direction: row;
    align-items: center;
    gap: 7px;
  }
  .toggle-row {
    cursor: pointer;
  }
  .toggle-row:hover {
    border-color: var(--line2);
  }
  .note {
    font-size: 11px;
    color: var(--faint);
    margin-top: 6px;
  }

  /* iOS-style switch on a native checkbox (keeps keyboard + screen reader support) */
  .switch {
    appearance: none;
    -webkit-appearance: none;
    flex: none;
    width: 36px;
    height: 20px;
    border-radius: 999px;
    background: var(--line2);
    position: relative;
    cursor: pointer;
    transition: background 0.15s;
  }
  .switch::after {
    content: "";
    position: absolute;
    top: 2px;
    left: 2px;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: #fff;
    transition: transform 0.15s;
  }
  .switch:checked {
    background: var(--accent);
  }
  .switch:checked::after {
    transform: translateX(16px);
  }

  .nudge {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    text-align: left;
    font-size: 12px;
    color: var(--muted);
    background: var(--high-bg);
    border: 1px solid color-mix(in srgb, var(--high) 35%, transparent);
    border-radius: 8px;
    padding: 9px 12px;
    margin-bottom: 6px;
  }
  .nudge :global(svg) {
    color: var(--high);
  }
  .nudge b {
    display: block;
    color: var(--text);
    font-size: 13px;
  }
  .nudge:hover {
    border-color: var(--high);
  }
</style>
