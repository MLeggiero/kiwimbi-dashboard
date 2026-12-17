<script lang="ts">
  // Agronomy's highlights: the year so far for each measure, against the same dates last year.
  // Participants are counted once a year and workshops are few, so there is no week or month here.
  import { yearCards } from '../lib/agronomy';
  import { fmtInt } from '../lib/format';
  import { app } from '../lib/state.svelte';
  import Icon from './Icon.svelte';

  const ICON = { up: 'arrow-up', down: 'arrow-down', same: 'minus' } as const;
  const cards = $derived(yearCards(app.data!));
</script>

<div class="cards">
  {#each cards as c (c.id)}
    <section class="card hcard" aria-label="{c.title}: {c.when}">
      <p class="when"><strong>{c.title}</strong> · {c.when}</p>
      <p class="value"><span class="num">{fmtInt(c.value)}</span> <span class="unit">{c.unit}</span></p>
      {#if c.change}
        <p class="change {c.change.tone}"><Icon name={ICON[c.change.tone]} size={16} /><span>{c.change.text}</span></p>
      {:else if c.value === null && !c.note}
        <p class="change">None recorded.</p>
      {/if}
      {#if c.note}
        <p class="note"><Icon name="info" size={15} /><span>{c.note}</span></p>
      {/if}
    </section>
  {/each}
</div>

<style>
  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 230px), 1fr));
    gap: 16px;
  }
  .hcard {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .hcard p {
    margin: 0;
  }
  .when {
    font-size: 14px;
    color: var(--ink-3);
  }
  .when strong {
    color: var(--ink-2);
  }
  .value {
    line-height: 1.15;
  }
  .value .num {
    font-size: 32px;
    font-weight: 700;
  }
  .unit {
    font-size: 15px;
    color: var(--ink-2);
  }
  .change {
    display: flex;
    gap: 6px;
    align-items: flex-start;
    font-size: 15px;
    font-weight: 600;
    color: var(--ink-2);
  }
  .change :global(svg) {
    flex: none;
    margin-top: 3px;
  }
  .change.up {
    color: var(--good);
  }
  .change.down {
    color: var(--crit);
  }
  .hcard .note {
    display: flex;
    gap: 8px;
    align-items: flex-start;
    margin-top: 4px;
    padding-top: 8px;
    border-top: 1px solid var(--rule);
    font-size: 14px;
    color: var(--ink-2);
  }
  .note :global(svg) {
    flex: none;
    margin-top: 3px;
    color: var(--ink-3);
  }
</style>
