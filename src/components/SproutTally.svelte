<script lang="ts">
  // Workshops as seedlings in garden beds: each sprout stands for a workshop (or a round number
  // of them, past 60). They grow in one after another as the beds come into view. Sizes and lean
  // vary in a fixed pattern (no randomness), so the beds look the same on every visit and in print.
  import { reducedMotion } from '../charts/common';
  import { fmtInt } from '../lib/format';

  let { count, label, animate = true }: { count: number; label: string; animate?: boolean } = $props();

  const unit = $derived([1, 2, 5, 10, 25, 50, 100].find((u) => count / u <= 60) ?? 250);
  const n = $derived(count > 0 ? Math.max(1, Math.round(count / unit)) : 0);
  const sprouts = $derived(
    Array.from({ length: n }, (_, i) => ({
      stem: 13 + ((i * 7) % 6),
      leaf: 0.85 + ((i * 13) % 5) * 0.07,
      lean: ((i * 11) % 9) - 4,
      flip: i % 3 === 1,
    })),
  );

  const still = $derived(!animate || reducedMotion());
  let el = $state<HTMLElement>();
  let growing = $state(false);
  /** Milliseconds between sprouts, so the beds fill in about a second and a half. */
  const step = $derived(n ? Math.min(60, 1500 / n) : 0);

  $effect(() => {
    if (still || !el || growing) return;
    if (typeof IntersectionObserver === 'undefined') {
      growing = true;
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          growing = true;
          io.disconnect();
        }
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => io.disconnect();
  });
</script>

<figure class="tally" bind:this={el}>
  <div class="bed" class:wait={!still && !growing} class:grow={!still && growing} role="img" aria-label="{label}: {fmtInt(count)}, shown as {n} sprouts of {fmtInt(unit)} each">
    {#each sprouts as s, i (i)}
      <span class="slot">
        <svg class="sprout" viewBox="0 0 24 32" width="36" height="48" aria-hidden="true" style:animation-delay="{Math.round(i * step)}ms" style:--lean="{s.lean}deg">
          <g transform={s.flip ? 'translate(24 0) scale(-1 1)' : undefined}>
            <path class="stem" d="M12 32 C12 {32 - s.stem / 2} {11 - s.lean * 0.2} {32 - s.stem} {12 - s.lean * 0.3} {30 - s.stem}" />
            <path class="leaf" transform="translate({12 - s.lean * 0.3} {30 - s.stem}) scale({s.leaf})" d="M0 0 C-2 -6 -8 -8 -11 -6 C-9 -1 -4 1 0 0 Z" />
            <path class="leaf two" transform="translate({12 - s.lean * 0.3} {31 - s.stem}) scale({s.leaf * 0.9})" d="M0 0 C2 -7 8 -10 11 -8 C10 -2 5 1 0 0 Z" />
          </g>
        </svg>
      </span>
    {/each}
  </div>
  <figcaption>Each sprout is {unit === 1 ? 'one workshop' : `${fmtInt(unit)} workshops`}.</figcaption>
</figure>

<style>
  .tally {
    margin: 0;
  }
  .bed {
    --row: 62px;
    --soil: 8px;
    display: flex;
    flex-wrap: wrap;
    align-content: flex-start;
    gap: 0 4px;
    min-height: var(--row);
    padding: 0 6px;
    background: linear-gradient(to top, #8a5a3b 0 var(--soil), transparent var(--soil)) 0 0 / 100% var(--row);
  }
  .slot {
    display: flex;
    align-items: flex-end;
    height: var(--row);
    padding-bottom: calc(var(--soil) - 2px);
  }
  .sprout {
    display: block;
    overflow: visible;
    transform: rotate(var(--lean));
    transform-origin: 50% 100%;
  }
  .stem {
    fill: none;
    stroke: var(--leaf-deep);
    stroke-width: 2.2;
    stroke-linecap: round;
  }
  .leaf {
    fill: var(--leaf);
    stroke: var(--leaf-deep);
    stroke-width: 0.8;
  }
  .leaf.two {
    fill: color-mix(in srgb, var(--leaf) 80%, var(--leaf-deep));
  }
  /* Until the beds come into view, the sprouts wait below the soil. */
  .wait .sprout {
    transform: scale(1, 0);
  }
  .grow .sprout {
    animation: sprout 0.5s cubic-bezier(0.2, 0.7, 0.3, 1.2) backwards;
  }
  @keyframes sprout {
    from {
      transform: rotate(var(--lean)) scale(0.2, 0);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .wait .sprout {
      transform: rotate(var(--lean));
    }
    .grow .sprout {
      animation: none;
    }
  }
  figcaption {
    margin-top: 10px;
    font-size: 13px;
    color: var(--ink-3);
  }
</style>
