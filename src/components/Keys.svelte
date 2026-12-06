<script lang="ts">
  import { accelParts, formatAccel } from "../lib/shortcuts";

  let { accel, small = false }: { accel: string; small?: boolean } = $props();
</script>

<span class="keys" class:small title={formatAccel(accel)} aria-label="Shortcut {formatAccel(accel)}">
  {#each accelParts(accel) as part, i (i)}<kbd>{part}</kbd>{/each}
</span>

<style>
  .keys {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    white-space: nowrap;
  }
  kbd {
    font: 600 11px/1 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    color: #d6d4df;
    background: var(--card2);
    border: 1px solid var(--line2);
    border-bottom-width: 2px;
    border-radius: 5px;
    padding: 3px 5px;
    min-width: 18px;
    text-align: center;
  }
  .small kbd {
    font-size: 10px;
    padding: 2px 4px;
    min-width: 15px;
  }
</style>
