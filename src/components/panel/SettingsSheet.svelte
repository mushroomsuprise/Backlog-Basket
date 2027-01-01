<script lang="ts">
  import { app } from "../../lib/store.svelte";
  import { syncConfigured } from "../../lib/sync";
  import { supportsAllWorkspaces } from "../../lib/window";
  import Icon from "../Icon.svelte";
  import ShortcutRecorder from "../ShortcutRecorder.svelte";
  import TwitchGlyph from "../TwitchGlyph.svelte";
  import Sheet from "./Sheet.svelte";
  import SyncPill, { syncTip } from "./SyncPill.svelte";

  let {
    onclose,
    ontwitch,
    onimport,
  }: {
    onclose: () => void;
    /** Opens the Twitch name sheet; `connect` also turns 4-8Live on once a name is saved. */
    ontwitch: (connect: boolean) => void;
    onimport: () => void;
  } = $props();

  let exportMsg = $state<{ ok: boolean; text: string } | null>(null);
  let exporting = $state(false);
  let confirmReset = $state(false);
  let confirmDisconnect = $state(false);

  async function exportBackup() {
    if (exporting) return;
    exporting = true;
    exportMsg = null;
    try {
      if (await app.exportBackup()) exportMsg = { ok: true, text: "Backup saved." };
    } catch (e) {
      exportMsg = { ok: false, text: `Couldn't save the backup. ${e instanceof Error ? e.message : String(e)}` };
    } finally {
      exporting = false;
    }
  }

  const isLinux = /Linux/i.test(navigator.userAgent) && !/Android/i.test(navigator.userAgent);
</script>

{#snippet toggle(checked: boolean, label: string, hint: string, onchange: (v: boolean) => void)}
  <label class="row toggle-row">
    <span class="txt"><b>{label}</b><span>{hint}</span></span>
    <input
      type="checkbox"
      class="switch"
      {checked}
      onchange={(e) => {
        onchange(e.currentTarget.checked);
        // Show the saved value again if the change is waiting for a confirmation.
        e.currentTarget.checked = checked;
      }}
    />
  </label>
{/snippet}

<Sheet title="Settings" {onclose}>
  <div class="flab">Connection</div>
  <div class="group">
    <div class="row">
      <span class="txt"><span>{syncTip(app.syncStatus, app.syncError)}</span></span>
      <SyncPill />
    </div>
    {#if syncConfigured}
      {@render toggle(
        app.prefs.liveConnected,
        "Connect to 4-8Live",
        "Share your Twitch name, current games and goal progress, and games you complete, with 4-8Live stream overlays.",
        (v) => {
          if (!v) confirmDisconnect = true;
          else if (app.hasTwitch) app.setLiveConnected(true);
          else ontwitch(true);
        },
      )}
      {#if confirmDisconnect}
        <div class="confirm" role="alert">
          <b>Disconnect and delete your 4-8Live data?</b>
          <span>
            This deletes your Twitch name, current games and completed games from 4-8Live, and can't be undone.
            Reconnecting won't bring back completed games. Your basket on this computer stays as it is.
          </span>
          <div class="confirm-actions">
            <span class="spacer"></span>
            <button class="btn ghost sm" onclick={() => (confirmDisconnect = false)}>Cancel</button>
            <button
              class="btn sm solid-danger"
              onclick={() => {
                confirmDisconnect = false;
                app.setLiveConnected(false);
              }}>Disconnect and delete</button
            >
          </div>
        </div>
      {/if}
    {/if}
    {#if app.liveConnected}
      <div class="row">
        <span class="txt name"><TwitchGlyph size={14} /><b>{app.data.twitchUsername}</b></span>
        <button class="btn ghost sm" onclick={() => ontwitch(false)}><Icon name="edit" />Edit</button>
      </div>
    {/if}
  </div>

  <div class="flab gap">Goals</div>
  {@render toggle(
    app.prefs.autoPick,
    "Auto-pick next game",
    "When you complete a game, fill its slot with a random game from your basket.",
    (v) => app.setPref("autoPick", v),
  )}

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

  <div class="flab gap">Global shortcuts</div>
  <div class="group">
    {#each app.activeGames as game (game.id)}
      <div class="row sc-row">
        <span class="txt"><b class="ellipsis">{game.title}</b>
          <span>{game.goal ? (game.goal.kind === "steps" ? "Ticks off the next step" : "Adds 1") : "Set a goal first"}</span>
        </span>
        {#if game.goal}
          <div class="sc-rec">
            <ShortcutRecorder
              label="Shortcut for {game.title}"
              value={app.shortcutFor(game.id)}
              onchange={(accel) => app.setShortcut(game.id, accel)}
            />
          </div>
        {/if}
      </div>
    {:else}
      <p class="note">Pick games for your goals to set shortcuts.</p>
    {/each}
  </div>
  <p class="note">
    Shortcuts work while other apps (like your game) are focused.{#if isLinux}
      On Linux they need an X11 session; Wayland doesn't allow global shortcuts.{/if}
  </p>

  <div class="flab gap">Backup</div>
  <div class="row">
    <span class="txt"><span>Save your basket to a file, or load one to move it to another computer.</span></span>
    <button class="btn ghost sm" disabled={exporting} onclick={exportBackup}><Icon name="download" />Export</button>
    <button class="btn ghost sm" onclick={onimport}><Icon name="upload" />Import</button>
  </div>
  {#if exportMsg}<p class="note" class:bad={!exportMsg.ok} role="status">{exportMsg.text}</p>{/if}

  <div class="flab gap">Start from scratch</div>
  {#if !confirmReset}
    <div class="row">
      <span class="txt"><span>Erase your list, goals and history on this computer and run setup again.</span></span>
      <button class="btn ghost sm danger" onclick={() => (confirmReset = true)}>Start from scratch</button>
    </div>
  {:else}
    <div class="confirm" role="alert">
      <b>Erase everything and start over?</b>
      <span>
        This deletes all {app.games.length} game{app.games.length === 1 ? "" : "s"} in your list, their goals and your
        completed history{app.liveConnected ? ", disconnects 4-8Live" : ""}, and can't be undone. Export a backup first if you might want them back.
      </span>
      <div class="confirm-actions">
        <button class="btn ghost sm" disabled={exporting} onclick={exportBackup}><Icon name="download" />Export backup</button>
        <span class="spacer"></span>
        <button class="btn ghost sm" onclick={() => (confirmReset = false)}>Cancel</button>
        <button class="btn sm solid-danger" onclick={() => app.resetAll()}>Erase and start over</button>
      </div>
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
  .sc-row {
    align-items: flex-start;
  }
  .sc-rec {
    width: 170px;
    flex: none;
  }
  .ellipsis {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .toggle-row:hover {
    border-color: var(--line2);
  }
  .note {
    font-size: 11px;
    color: var(--faint);
    margin-top: 6px;
  }
  .note.bad {
    color: var(--danger);
  }
  .danger {
    color: var(--danger);
    border-color: color-mix(in srgb, var(--danger) 40%, transparent);
  }
  .danger:hover:not(:disabled) {
    color: var(--danger);
    border-color: var(--danger);
  }
  .confirm {
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 12px;
    color: var(--muted);
    background: color-mix(in srgb, var(--danger) 8%, var(--card));
    border: 1px solid color-mix(in srgb, var(--danger) 45%, transparent);
    border-radius: 8px;
    padding: 10px 12px;
  }
  .confirm b {
    color: var(--text);
    font-size: 13px;
  }
  .confirm-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 4px;
  }
  .spacer {
    flex: 1;
  }
  .solid-danger {
    background: var(--danger);
    color: #2a0808;
  }
  .solid-danger:hover:not(:disabled) {
    background: #fb8f8f;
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

</style>
