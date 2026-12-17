<script lang="ts">
  // Agronomy, by the year: the year's participant count, the workshops held so far that year
  // (as seedlings in garden beds) and the seed returned after the harvest (as a pile that fills
  // up). These are yearly figures, so the timeline's dates don't change them.
  import SeedPile from '../components/SeedPile.svelte';
  import SproutTally from '../components/SproutTally.svelte';
  import { AGRONOMY, PHOTOS } from '../content';
  import { fmtInt } from '../lib/format';
  import type { Story } from '../lib/story';
  import Chapter from './Chapter.svelte';
  import Stat from './Stat.svelte';

  let { story }: { story: Story } = $props();
  const a = $derived(story.agronomy);
  const seeds = $derived(a.seeds && a.seeds.kg > 0 ? a.seeds : null);
  const workshops = $derived(a.workshops && a.workshops.value > 0 ? a.workshops : null);
</script>

<Chapter id="agronomy" n="04" kicker={AGRONOMY.kicker} title={AGRONOMY.title} tone="earth" photo={PHOTOS.garden} flip>
  {#snippet intro()}
    <p class="body">{AGRONOMY.body}</p>
  {/snippet}

  {#if a.participants || workshops}
    <div class="s-pair stats">
      {#if a.participants}
        <Stat value={fmtInt(a.participants.value)} label="people in the agronomy program" text="The program’s yearly count, for {a.participants.window.year}." />
      {/if}
      {#if workshops}
        <Stat value={fmtInt(workshops.value)} label="agronomy workshops" text="Held {workshops.window.phrase}." />
      {/if}
    </div>
  {/if}

  <div class="s-pair">
    <div class="s-block">
      <h3>Workshops {workshops ? workshops.window.phrase : ''}</h3>
      <p class="s-note">{AGRONOMY.workshops}</p>
      {#if workshops}
        <SproutTally count={workshops.value} label="Agronomy workshops {workshops.window.phrase}" />
      {:else}
        <p class="none">None reported yet.</p>
      {/if}
    </div>
    <div class="s-block">
      <h3>Seed returned {seeds ? seeds.window.phrase : ''}</h3>
      <p class="s-note">{AGRONOMY.seed}</p>
      {#if seeds}
        <SeedPile kg={seeds.kg} scaleKg={seeds.scaleKg} label="Seed returned {seeds.window.phrase}" />
      {:else}
        <p class="none">None reported yet.</p>
      {/if}
    </div>
  </div>
</Chapter>

<style>
  .stats {
    margin-top: clamp(40px, 5vw, 64px);
  }
  .none {
    margin: 0;
    font-size: 15px;
    color: var(--ink-3);
  }
</style>
