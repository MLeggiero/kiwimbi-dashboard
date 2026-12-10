<script lang="ts">
  import { MISSION, PHOTOS } from '../content';
  import { fmtInt } from '../lib/format';
  import type { Story } from '../lib/story';

  let { story }: { story: Story } = $props();
  const p = $derived(story.period);
  const when = $derived(p.phrase === 'so far this year' ? 'This year' : `${p.phrase[0].toUpperCase()}${p.phrase.slice(1)}`);
  // Learning leads the page: books and teaching. Lunches follow in their own chapter.
  const figures = $derived(
    [
      { value: story.books.total, label: 'books borrowed' },
      { value: story.hours.total, label: 'teaching contact hours' },
    ].filter((f): f is { value: number; label: string } => f.value !== null),
  );
  const booksADay = $derived(story.books.total !== null && story.books.perSchoolDay ? Math.round(story.books.perSchoolDay) : null);
  const hoursAWeek = $derived(story.hours.total !== null && story.hoursPerWeek ? Math.round(story.hoursPerWeek) : null);
  const photo = PHOTOS.hero;
  let failed = $state(false);
</script>

<section class="hero" aria-labelledby="hero-title">
  <div class="frame" class:failed>
    {#if !failed}
      <img src={photo.src} srcset={photo.srcset} sizes="100vw" alt={photo.alt} style:object-position={photo.focus} fetchpriority="high" referrerpolicy="no-referrer" onerror={() => (failed = true)} />
    {/if}
    <p class="credit">{photo.caption} Photo © Kiwimbi</p>
  </div>
  <div class="wrap">
    <div class="panel">
      {#if figures.length}
        <p class="kicker">Reading and teaching · {p.label}</p>
        <h1 id="hero-title" class="display" class:pair={figures.length > 1}>
          {#each figures as f (f.label)}
            <span class="fig"><span class="big num">{fmtInt(f.value)}</span> {f.label}</span>
          {/each}
        </h1>
        {#if booksADay || hoursAWeek}
          <p class="lede">
            {when}: about {#if booksADay}<strong>{fmtInt(booksADay)}</strong> books a school day{/if}{booksADay && hoursAWeek ? ', and ' : ''}{#if hoursAWeek}<strong>{fmtInt(hoursAWeek)}</strong> teaching contact hours in a typical school week{/if}.
          </p>
        {/if}
      {:else}
        <p class="kicker">Kiwimbi · {p.label}</p>
        <h1 id="hero-title" class="display">Opportunity through education</h1>
        <p class="lede">No books or teaching hours reported {p.phrase}. Kiwimbi works in {MISSION.region}.</p>
      {/if}
    </div>
  </div>
</section>

<style>
  .hero {
    position: relative;
    padding-bottom: clamp(32px, 5vw, 64px);
  }
  .frame {
    position: relative;
    height: clamp(340px, 64vh, 660px);
    overflow: hidden;
    background: var(--lake-2);
  }
  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .credit {
    position: absolute;
    right: 12px;
    bottom: 8px;
    margin: 0;
    padding: 2px 8px;
    font-size: 12px;
    color: #fff;
    background: rgba(0, 0, 0, 0.45);
    border-radius: 2px;
  }
  .panel {
    position: relative;
    margin-top: -190px;
    max-width: 780px;
    padding: 30px clamp(22px, 4vw, 44px) 36px;
    background: var(--lake);
    color: var(--on-lake);
  }
  .kicker {
    color: var(--sun);
  }
  h1 {
    color: var(--on-lake);
    font-size: clamp(34px, 4.6vw, 58px);
    text-wrap: balance;
  }
  .fig {
    display: block;
  }
  .pair {
    display: flex;
    flex-wrap: wrap;
    gap: 18px clamp(28px, 4vw, 48px);
    font-size: clamp(26px, 2.9vw, 36px);
  }
  .pair .fig {
    flex: 1 1 240px;
  }
  .big {
    display: block;
    color: var(--sun);
    font-size: clamp(72px, 11vw, 140px);
    line-height: 0.9;
    letter-spacing: -0.03em;
  }
  .pair .big {
    font-size: clamp(64px, 8vw, 104px);
  }
  .lede {
    margin: 18px 0 0;
    font-size: clamp(17px, 1.6vw, 20px);
    line-height: 1.55;
    color: var(--on-lake);
    max-width: 36em;
  }
  .lede strong {
    color: var(--sun);
  }
  @media (max-width: 700px) {
    .frame {
      height: clamp(260px, 52vh, 420px);
    }
    .panel {
      margin-top: -56px;
      margin-left: calc(var(--gutter) * -1);
      margin-right: calc(var(--gutter) * -1);
    }
    .credit {
      bottom: 64px;
    }
  }
</style>
