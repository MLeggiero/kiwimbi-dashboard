<script lang="ts">
  // The story's timeline: four quick ranges, 1 week, 1 month, 3 months and YTD. YTD is greyed
  // out until reports reach back to January 1 (the round of reporting began partway through a
  // year). The dashboard has the full date controls.
  import { dayParts, fmtRange } from '../../shared/dates';
  import { storyOffersYtd, storyPresets, type Preset } from '../lib/presets';
  import { app } from '../lib/state.svelte';
  import Icon from './Icon.svelte';

  let { onprint }: { onprint: () => void } = $props();

  const ds = $derived(app.data!);
  const year = $derived(dayParts(ds.today).y);
  const labels: Record<string, string> = { last1w: '1 week', last1m: '1 month', last3m: '3 months', ytd: 'YTD' };
  const ytdOff = $derived(!storyOffersYtd(ds));
  const choices = $derived(storyPresets(ds).map((p): { id: Preset; label: string; off: boolean } => ({ id: p, label: labels[p], off: p === 'ytd' && ytdOff })));
  const from = $derived(app.range[0]);
  const to = $derived(app.range[1]);
</script>

<div class="timeline no-print">
  <div class="bar">
    <div class="pick">
      <span class="lbl" id="timeline-label">Timeline</span>
      <div class="choices" role="group" aria-labelledby="timeline-label">
        {#each choices as c (c.id)}
          <button aria-pressed={app.activePreset === c.id} disabled={c.off} title={c.off ? `Year to date opens on January 1, ${year + 1}` : undefined} onclick={() => app.setPreset(c.id)}>{c.label}</button>
        {/each}
      </div>
    </div>
    <span class="range num" aria-live="polite"><span class="showing">Showing</span> {fmtRange(from, to)}</span>
    <button class="print" onclick={onprint} title="An impact report for these dates: print it, or choose “Save as PDF” in the print window">
      <Icon name="printer" size={15} /> Print report
    </button>
  </div>
</div>

<style>
  .timeline {
    border-top: 1px solid var(--rule);
  }
  .bar {
    display: flex;
    align-items: center;
    gap: 8px 24px;
    min-height: 44px;
  }
  .pick {
    display: flex;
    align-items: center;
    gap: 14px;
    flex: 1;
    min-width: 0;
  }
  .lbl {
    flex: none;
    padding-right: 14px;
    border-right: 1px solid var(--rule-strong);
    font-size: 12px;
    font-weight: 800;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--earth-deep);
  }
  .choices {
    display: flex;
    gap: 4px 18px;
    overflow-x: auto;
    scrollbar-width: none;
    min-width: 0;
  }
  .choices button {
    flex: none;
    border: 0;
    border-bottom: 3px solid transparent;
    background: none;
    padding: 10px 0 7px;
    font-size: 14px;
    font-weight: 600;
    color: var(--ink-2);
    cursor: pointer;
    white-space: nowrap;
  }
  .choices button:hover {
    color: var(--ink);
  }
  .choices button:disabled {
    color: var(--ink-3);
    opacity: 0.45;
    cursor: not-allowed;
  }
  .choices button[aria-pressed='true'] {
    color: var(--ink);
    font-weight: 800;
    border-bottom-color: var(--earth);
  }
  .range {
    flex: none;
    font-size: 13px;
    font-weight: 700;
    color: var(--ink-2);
  }
  .showing {
    font-weight: 400;
    color: var(--ink-3);
  }
  .print {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 32px;
    padding: 0 12px;
    border: 1px solid var(--ink);
    border-radius: 3px;
    background: transparent;
    color: var(--ink);
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
    white-space: nowrap;
  }
  .print:hover {
    background: var(--ink);
    color: var(--paper);
  }
  @media (max-width: 720px) {
    .bar {
      flex-direction: column;
      align-items: stretch;
      gap: 0;
    }
    .range {
      padding-bottom: 8px;
    }
    .print {
      align-self: flex-start;
      margin-bottom: 10px;
    }
  }
</style>
