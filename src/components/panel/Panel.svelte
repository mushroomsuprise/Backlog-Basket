<script lang="ts">
  import { app } from "../../lib/store.svelte";
  import Icon from "../Icon.svelte";
  import TwitchGlyph from "../TwitchGlyph.svelte";
  import ChangeGame from "./ChangeGame.svelte";
  import EditTwitch from "./EditTwitch.svelte";
  import GoalCard from "./GoalCard.svelte";
  import GoalEditor from "./GoalEditor.svelte";
  import ManageList from "./ManageList.svelte";
  import ImportSheet from "./ImportSheet.svelte";
  import SettingsSheet from "./SettingsSheet.svelte";

  type SheetState =
    | { kind: "edit"; gameId: string }
    | { kind: "change"; slot: number }
    | { kind: "manage" }
    | { kind: "settings" }
    | { kind: "twitch"; fromSettings?: boolean; connect?: boolean }
    | { kind: "import"; fromSettings?: boolean }
    | null;

  let sheet = $state<SheetState>(null);
  // Sheets opened from Settings go back to Settings when closed.
  const close = () => (sheet = sheet && "fromSettings" in sheet && sheet.fromSettings ? { kind: "settings" } : null);

  // Dot on the gear when the 4-8Live upload needs attention.
  const attention = $derived(
    app.syncStatus === "error"
      ? { tone: "red", why: "4-8Live upload error" }
      : app.syncStatus === "no-network"
        ? { tone: "amber", why: "No internet" }
        : app.syncStatus === "delete-waiting"
          ? { tone: "amber", why: "4-8Live data not deleted yet" }
          : null,
  );

  const stats = $derived(app.stats);
  const filled = $derived(app.activeGames.length);
</script>

<div class="panel">
  <header class="phead">
    <div class="tile"><Icon name="basket" size={18} /></div>
    <div class="id">
      <div class="t">Backlog Basket</div>
      {#if app.liveConnected}
        <button class="who" title="Edit Twitch username" onclick={() => (sheet = { kind: "twitch" })}>
          <TwitchGlyph size={12} />{app.data.twitchUsername}
        </button>
      {/if}
    </div>
    <button
      class="iconbtn gear"
      aria-label={attention ? `Settings (${attention.why})` : "Settings"}
      title={attention ? `Settings · ${attention.why}` : "Settings"}
      onclick={() => (sheet = { kind: "settings" })}
    >
      <Icon name="gear" size={17} />
      {#if attention}<i class="dot {attention.tone}"></i>{/if}
    </button>
  </header>
  <div class="stats">
    <div>
      <div class="k">In basket</div>
      <div class="v">{stats.inBasket}</div>
      <div class="s">{stats.low} low · {stats.high} high</div>
    </div>
    <div>
      <div class="k">Completed</div>
      <div class="v">{stats.completed}</div>
      <div class="s">{stats.completedThisWeek ? `+${stats.completedThisWeek} this week` : "None this week"}</div>
    </div>
    <div>
      <div class="k">Progress</div>
      <div class="v">{stats.withGoals ? `${stats.avgProgress}%` : "–"}</div>
      <div class="s">Across goals</div>
    </div>
  </div>

  <div class="label"><Icon name="target" />Current goals<span class="right">{filled} of 3</span></div>

  <div class="goals">
    {#each app.slots as game, slot (game?.id ?? `empty-${slot}`)}
      <GoalCard
        {game}
        {slot}
        onedit={() => game && (sheet = { kind: "edit", gameId: game.id })}
        onchange={() => (sheet = { kind: "change", slot })}
      />
    {/each}
  </div>

  <div class="pfoot">
    <button class="btn ghost" onclick={() => (sheet = { kind: "manage" })}><Icon name="list" />Manage list</button>
  </div>
</div>

{#if sheet?.kind === "edit"}
  {@const game = app.byId(sheet.gameId)}
  {#if game}<GoalEditor {game} onclose={close} />{/if}
{:else if sheet?.kind === "change"}
  <ChangeGame slot={sheet.slot} onclose={close} />
{:else if sheet?.kind === "manage"}
  <ManageList onclose={close} />
{:else if sheet?.kind === "twitch"}
  <EditTwitch onclose={close} connect={sheet.connect} />
{:else if sheet?.kind === "settings"}
  <SettingsSheet
    onclose={close}
    ontwitch={(connect) => (sheet = { kind: "twitch", fromSettings: true, connect })}
    onimport={() => (sheet = { kind: "import", fromSettings: true })}
  />
{:else if sheet?.kind === "import"}
  <ImportSheet onclose={close} replacing />
{/if}

<style>
  .panel {
    height: 100%;
    display: flex;
    flex-direction: column;
    padding: 14px;
    overflow: auto;
  }
  .phead {
    display: flex;
    align-items: center;
    gap: 10px;
    background: var(--page);
    border: 1px solid var(--line);
    border-radius: 12px 12px 0 0;
    padding: 12px;
  }
  .id {
    min-width: 0;
    flex: 1;
  }
  .t {
    font-weight: 700;
    font-size: 14px;
  }
  .who {
    font-size: 12px;
    color: var(--muted);
    display: flex;
    align-items: center;
    gap: 5px;
    border-radius: 5px;
    padding: 0 3px;
    margin-left: -3px;
  }
  .who:hover {
    color: var(--text);
    background: var(--card2);
  }
  .stats {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    background: var(--bg);
    border: 1px solid var(--line);
    border-top: 0;
    border-radius: 0 0 12px 12px;
    margin-bottom: 16px;
  }
  .stats > div {
    padding: 9px 12px;
    border-left: 1px solid var(--line);
    min-width: 0;
  }
  .stats > div:first-child {
    border-left: 0;
  }
  .k {
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .v {
    font-size: 15px;
    font-weight: 700;
    margin-top: 1px;
  }
  .s {
    font-size: 11px;
    color: var(--faint);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .goals {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-top: 10px;
  }
  .pfoot {
    margin-top: auto;
    display: flex;
    gap: 8px;
    padding-top: 12px;
  }
  .gear {
    position: relative;
    width: 32px;
    height: 32px;
  }
  .dot {
    position: absolute;
    top: 5px;
    right: 5px;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    border: 1.5px solid var(--page);
    box-sizing: content-box;
  }
  .dot.amber {
    background: var(--high);
  }
  .dot.red {
    background: var(--danger);
  }
  .pfoot .btn {
    flex: 1;
  }
</style>
