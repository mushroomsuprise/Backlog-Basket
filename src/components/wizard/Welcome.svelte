<script lang="ts">
  import Icon from "../Icon.svelte";
</script>

<div class="hero">
  <div class="tile big"><Icon name="basket" size={40} /></div>
  <h1>Welcome to Backlog Basket</h1>
  <p class="sub">
    Turn your pile of unplayed games into three focused goals, and share your progress with your Twitch chat.
  </p>
  <div class="bullets">
    <div><b><Icon name="list" />Fill the basket</b>List games by how big a commitment they are.</div>
    <div><b><Icon name="target" />Pick three</b>Choose your current focus. Mix it up.</div>
    <div><b><Icon name="flag" />Track goals</b>Set steps per game and tick them off as you play.</div>
  </div>
</div>

<style>
  .hero {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
  }
  .tile.big {
    width: 76px;
    height: 76px;
    border-radius: 20px;
    margin-bottom: 22px;
  }
  .hero p {
    max-width: 430px;
  }
  .bullets {
    display: flex;
    gap: 12px;
    margin-top: 28px;
  }
  .bullets div {
    background: var(--page);
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 12px 14px;
    width: 180px;
    text-align: left;
    font-size: 12px;
    color: var(--muted);
  }
  .bullets b {
    display: flex;
    gap: 6px;
    align-items: center;
    color: var(--text);
    font-size: 13px;
    margin-bottom: 3px;
  }
  .bullets b :global(svg) {
    color: var(--accent2);
  }
</style>
