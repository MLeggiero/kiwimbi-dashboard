<script lang="ts" module>
  // Slots for the largest pile, in the order seed would pour onto it: a seed's slot is the
  // smallest mound (same shape, scaled) that still holds it, so any number of seeds forms a
  // mound, and more seed makes it wider and taller together. Worked out once, with no
  // randomness, so the pile looks the same on every visit.
  const W = 320;
  const GROUND = 128;
  const CX = W / 2;
  const R = 140; // half-width of the largest mound
  const H = 92; // its height
  const RX = 5.6;
  const RY = 3.7;
  const DX = 10.6;
  const DY = 6.3;

  interface Slot {
    x: number;
    y: number;
    s: number;
  }

  function makeSlots(): Slot[] {
    const out: Slot[] = [];
    for (let k = 0; k * DY + 2 * RY <= H; k++) {
      const y = GROUND - RY - k * DY;
      const top = GROUND - y + RY;
      const shift = k % 2 ? DX / 2 : 0;
      for (let j = -Math.ceil(R / DX) - 1; j <= Math.ceil(R / DX) + 1; j++) {
        const x = CX + j * DX + shift;
        const u = Math.abs(x - CX) + RX * 0.6;
        // Smallest scale s at which the mound y = s·H·(1 − u²/(s·R)²) covers this seed's top.
        const s = (top + Math.sqrt(top * top + (4 * H * H * u * u) / (R * R))) / (2 * H);
        if (s <= 1) out.push({ x, y, s });
      }
    }
    return out.sort((a, b) => a.s - b.s || b.y - a.y || a.x - b.x);
  }

  const SLOTS = makeSlots();
  /** The most seeds a pile draws. The amount each seed stands for rounds up to keep under it. */
  export const MAX_SEEDS = Math.min(220, SLOTS.length);
  /** The drawing starts just above the largest mound: no empty sky above a full pile. */
  const TOP = GROUND - H - 10;
  const UNITS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2500, 5000, 10000];
  export const seedUnit = (kg: number) => UNITS.find((u) => kg / u <= MAX_SEEDS) ?? 25000;
</script>

<script lang="ts">
  // Seed returned as a pile: each seed stands for a round number of kilograms. The pile fills
  // as it comes into view (seeds drop in and the total counts up), like the bookshelf of books
  // borrowed. Without motion (reduced-motion settings, print) it is drawn complete.
  import { untrack } from 'svelte';
  import { reducedMotion } from '../charts/common';
  import { fmtInt } from '../lib/format';

  interface Props {
    kg: number;
    /** Sizes the seeds: the most kilograms any year has had, so a seed means the same all year. */
    scaleKg?: number;
    /** What the pile shows, for screen readers: "Seed returned so far in 2026". */
    label: string;
    animate?: boolean;
    /** Write the kilograms above the pile (the printed report has its own number). */
    showTotal?: boolean;
  }
  let { kg, scaleKg = kg, label, animate = true, showTotal = true }: Props = $props();

  const unit = $derived(seedUnit(Math.max(kg, scaleKg)));
  const count = $derived(kg > 0 ? Math.min(MAX_SEEDS, Math.max(1, Math.round(kg / unit))) : 0);

  /** Each seed sits a little off its slot, turned its own way, so the pile looks poured. */
  const seeds = $derived(
    SLOTS.slice(0, count).map((slot, i) => ({
      x: slot.x + (((i * 13) % 7) - 3) * 0.32,
      y: slot.y + (((i * 7) % 5) - 2) * 0.22,
      rot: ((i * 47) % 70) - 35,
      shade: 0.86 + ((i * 29) % 15) / 100,
    })),
  );

  const width = $derived(count ? Math.max(...seeds.map((s) => Math.abs(s.x - CX))) + RX + 8 : 40);
  const still = $derived(!animate || reducedMotion());
  /** Milliseconds between seeds, so the whole pile pours in about two and a half seconds. */
  const step = $derived(count ? Math.min(28, 2400 / count) : 0);

  let el = $state<HTMLElement>();
  /** Set once the pile comes into view: the seed pours in and the total counts up. */
  let pouring = $state(false);
  let counted = $state(0);
  const total = $derived(still ? kg : counted);

  $effect(() => {
    if (still || !el || pouring) return;
    if (typeof IntersectionObserver === 'undefined') {
      pouring = true;
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          pouring = true;
          io.disconnect();
        }
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => io.disconnect();
  });

  // The total counts up as the seeds land (each lands about 0.45 s after it starts to fall).
  $effect(() => {
    const target = kg;
    if (still || !pouring) return;
    const from = untrack(() => counted);
    const t0 = performance.now();
    const ms = Math.max(1, untrack(() => count * step));
    let frame = 0;
    const tick = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - t0 - 450) / ms));
      counted = from + (target - from) * p;
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  });
</script>

<figure class="pile" bind:this={el}>
  {#if showTotal}<p class="total" aria-hidden="true"><span class="n display num">{fmtInt(total)}</span> <span class="u">kg</span></p>{/if}
  <svg class:pour={pouring && !still} class:wait={!pouring && !still} viewBox="0 {TOP} {W} {GROUND + 12 - TOP}" role="img" aria-label="{label}: {fmtInt(kg)} kilograms of seed, shown as {count} seeds of {fmtInt(unit)} kg each">
    <ellipse class="shadow" cx={CX} cy={GROUND + 1.5} rx={width} ry="6" />
    <line class="ground" x1="8" x2={W - 8} y1={GROUND + 0.5} y2={GROUND + 0.5} />
    {#each seeds as s, i (i)}
      <g transform="translate({s.x.toFixed(1)} {s.y.toFixed(1)}) rotate({s.rot})">
        <g class="seed" style:animation-delay="{Math.round(i * step)}ms">
          <ellipse class="body" rx={RX} ry={RY} fill-opacity={s.shade} />
          <ellipse class="shine" cx={-RX * 0.35} cy={-RY * 0.38} rx={RX * 0.38} ry={RY * 0.3} />
        </g>
      </g>
    {/each}
  </svg>
  {#if count}<figcaption>Each seed is {fmtInt(unit)} kg returned.</figcaption>{/if}
</figure>

<style>
  .pile {
    margin: 0;
    /* One warm seed color that stands out on light and dark pages alike. */
    --seed: #b4602d;
  }
  .total {
    margin: 0 0 4px;
    color: var(--deep, var(--ink));
  }
  .total .n {
    font-size: clamp(44px, 5.4vw, 68px);
  }
  .total .u {
    font-size: 22px;
    font-weight: 700;
  }
  svg {
    display: block;
    width: 100%;
    height: auto;
    overflow: visible;
  }
  .shadow {
    fill: currentColor;
    color: var(--ink);
    opacity: 0.08;
  }
  .ground {
    stroke: var(--rule-strong);
    stroke-width: 1.5;
    stroke-linecap: round;
  }
  .body {
    fill: var(--seed);
    stroke: rgba(40, 20, 8, 0.38);
    stroke-width: 0.6;
  }
  .shine {
    fill: #ffffff;
    opacity: 0.38;
  }
  /* Until the pile comes into view, the seed waits out of sight. */
  .wait .seed {
    opacity: 0;
  }
  .pour .seed {
    animation: drop 0.55s cubic-bezier(0.35, 0.05, 0.4, 1) backwards;
  }
  @keyframes drop {
    0% {
      transform: translateY(-60px);
      opacity: 0;
    }
    35% {
      opacity: 1;
    }
    82% {
      transform: translateY(1.2px);
    }
    100% {
      transform: none;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .pour .seed {
      animation: none;
    }
    .wait .seed {
      opacity: 1;
    }
  }
  figcaption {
    margin-top: 10px;
    font-size: 13px;
    color: var(--ink-3);
  }
</style>
