import { describe, expect, it } from 'vitest';
import { agronomyStory, countDiff, participantsTakeaway, participantYears, seedYears, soFarTakeaway, visitsPerParticipant, yearCards, yearWindow } from '../src/lib/agronomy';
import { NO_COMPARE } from '../src/lib/compare';
import { buildDataset } from '../src/lib/dataset';
import { countChange, periodChange, thinNote } from '../src/lib/highlights';
import { aggregate, levelStats, makeBuckets, measureValue, rangeStats } from '../src/lib/series';
import type { ChartTheme } from '../src/lib/theme.svelte';
import { makeViewContext } from '../src/lib/view';
import { buildTimeSeries } from '../src/charts/timeseries';
import { FORM_HEADER, makeFakeSheet } from '../dev/fake-sheet';
import { isoToDay } from '../shared/dates';
import { toPublicPayload } from '../shared/payload';
import { runPipeline, type Cell } from '../shared/pipeline';
import type { PublicFact, PublicPayload } from '../shared/types';

const d = isoToDay;
const opts = { today: '2026-12-16', timezone: 'Africa/Nairobi', generatedAt: '', hashName: (n: string) => `id_${n}` };
const theme = { series: ['#1', '#2', '#3', '#4', '#5', '#6'], holiday: '#h', hatch: '#c', ink: '#i', ink2: '#j', ink3: '#k', card: '#f', grid: '#g', axis: '#a', ghost: '#o' } as unknown as ChartTheme;

function dataset(facts: PublicFact[], today = '2026-12-16') {
  const payload: PublicPayload = {
    version: 1,
    generatedAt: '',
    today,
    timezone: 'Africa/Nairobi',
    latestSubmission: today,
    facts,
    mentors: { week: {}, month: {}, term: {}, range: {} },
    terms: [],
    targets: [],
    quality: null,
    viewer: { email: '', isManager: true },
  };
  return buildDataset(payload);
}

/** A year's participant count, given for the whole year. */
const count = (year: number, v: number): PublicFact => ({ m: 'agronomy_participants', s: `${year}-01-01`, e: `${year}-12-31`, v, t: `${year}-02-16` });
const workshop = (day: string, v = 1): PublicFact => ({ m: 'agronomy_workshops', s: day, e: day, v, t: day });

describe('participants are counted once a year', () => {
  const ds = dataset([count(2025, 176), count(2026, 214)]);

  it('holds the year’s count on every day it covers, and never adds it up', () => {
    expect(levelStats(ds, ['agronomy_participants'], d('2026-03-01'), d('2026-03-31'))).toMatchObject({ peak: 214, latest: 214 });
    expect(measureValue(ds, ['agronomy_participants'], d('2025-06-01'), d('2026-06-30'))).toBe(214);
    const st = rangeStats(ds, ['agronomy_participants', 'agronomy_workshops'], d('2026-03-01'), d('2026-03-31'));
    expect(st.total).toBe(0);
    expect(st.coveredDays).toBe(31);
    expect(participantYears(ds)).toEqual([
      { year: 2025, value: 176 },
      { year: 2026, value: 214 },
    ]);
  });

  it('counts a year whose count was given for a single day', () => {
    const one = dataset([{ m: 'agronomy_participants', s: '2026-11-24', e: '2026-11-24', v: 203, t: '2026-11-24' }]);
    expect(participantYears(one)).toEqual([{ year: 2026, value: 203 }]);
  });

  it('compares the counts themselves, whatever the periods’ lengths, with no thin-figures note', () => {
    const c = periodChange(ds, ['agronomy_participants'], [d('2026-01-01'), d('2026-12-16')], [d('2025-12-20'), d('2025-12-31')], true);
    expect(c).toMatchObject({ a: 214, b: 176, level: true });
    expect(c.change).toBeCloseTo(214 / 176 - 1);
    expect(thinNote(c, 'this year', 'before')).toBeNull();
  });

  it('charts the count itself in every period, with no running total, average or per-day rate', () => {
    // The chart's "no reports" hatching draws on a canvas: a stand-in is enough here.
    const pen = { beginPath() {}, moveTo() {}, lineTo() {}, stroke() {} };
    (globalThis as { document?: unknown }).document ??= { createElement: () => ({ getContext: () => pen }) };
    for (const view of ['weekly', 'cumulative', 'rate'] as const) {
      const ctx = makeViewContext(ds, d('2025-11-01'), d('2026-02-28'), 'month', view, NO_COMPARE, theme);
      const chart = buildTimeSeries({ ctx, title: 'People', series: [{ name: 'Participants', color: '#2', metrics: ['agronomy_participants'] }], unit: 'participants', activeDays: 'all' });
      expect(chart.table.rows.map((r) => r[1])).toEqual([176, 176, 214, 214]);
      expect(chart.summary).toMatch(/up to 214 participants/);
    }
    expect(aggregate(ds, ['agronomy_participants'], makeBuckets(d('2024-12-01'), d('2025-01-31'), 'month', [])).values).toEqual([null, 176]);
  });

  it('titles the yearly chart with the latest count against the year before', () => {
    expect(participantsTakeaway(ds)).toBe('214 people in the agronomy program in 2026, 38 more than in 2025');
    expect(participantsTakeaway(dataset([count(2026, 214)]))).toBe('214 people in the agronomy program in 2026');
    expect(participantsTakeaway(dataset([workshop('2026-03-12')]))).toBe('No agronomy participants counted yet');
  });

  it('divides each period’s visits by that year’s count', () => {
    const withVisits = dataset([count(2026, 200), { m: 'agronomy_visits', s: '2026-03-01', e: '2026-03-31', v: 80, t: '2026-04-02' }]);
    const ctx = makeViewContext(withVisits, d('2026-03-01'), d('2026-04-30'), 'month', 'weekly', NO_COMPARE, theme);
    const r = visitsPerParticipant(ctx);
    expect(r.people).toEqual([200, 200]);
    expect(r.ratio[0]).toBeCloseTo(0.4);
    expect(r.ratio[1]).toBeNull();
    expect(r.overall).toBeCloseTo(0.4);
  });
});

describe('the story counts agronomy by the year', () => {
  const facts: PublicFact[] = [
    count(2026, 214),
    workshop('2026-03-12'),
    workshop('2026-05-20'),
    workshop('2026-09-09', 2),
    { m: 'agronomy_seeds', s: '2025-08-11', e: '2025-08-22', v: 380, t: '2025-08-23' },
    { m: 'agronomy_seeds', s: '2026-01-12', e: '2026-01-23', v: 140, t: '2026-01-24' },
    { m: 'agronomy_seeds', s: '2026-08-10', e: '2026-08-21', v: 520, t: '2026-08-22' },
  ];
  const ds = dataset(facts);

  it('gives the year’s count and the workshops and seed so far that year, whatever the dates picked', () => {
    const a = agronomyStory(ds, d('2026-12-16'));
    expect(a.participants).toMatchObject({ value: 214, window: { year: 2026 } });
    expect(a.workshops).toMatchObject({ value: 4, window: { year: 2026, phrase: 'so far in 2026' } });
    expect(a.seeds?.kg).toBeCloseTo(660);
    expect(a.seeds?.scaleKg).toBeCloseTo(660);
  });

  it('falls back to last year while nothing is reported yet this year', () => {
    const early = dataset(facts, '2027-02-10');
    const a = agronomyStory(early, d('2027-02-10'));
    expect(a.participants).toMatchObject({ value: 214, window: { year: 2026 } });
    expect(a.workshops?.window.phrase).toBe('in 2026');
    expect(a.seeds?.window.phrase).toBe('in 2026');
    expect(seedYears(early).map((y) => [y.year, Math.round(y.kg)])).toEqual([
      [2025, 380],
      [2026, 660],
    ]);
  });

  it('says when the figures start partway through a year', () => {
    const late = dataset([workshop('2026-09-09'), { m: 'meals_kidek', s: '2026-07-27', e: '2026-07-31', v: 500, t: '2026-08-01' }]);
    expect(yearWindow(late, 'agronomy_workshops', d('2026-12-16'))?.phrase).toBe('since July 27, 2026');
    expect(yearWindow(late, 'agronomy_seeds', d('2026-12-16'))).toBeNull();
  });
});

describe('the managers’ page compares the year so far with the same dates last year', () => {
  const ds = dataset([
    count(2025, 176),
    count(2026, 214),
    workshop('2025-03-03'),
    workshop('2025-06-10'),
    workshop('2026-02-11'),
    workshop('2026-04-15'),
    workshop('2026-07-08'),
    { m: 'agronomy_seeds', s: '2025-08-11', e: '2025-08-22', v: 380, t: '2025-08-23' },
    { m: 'agronomy_seeds', s: '2026-08-10', e: '2026-08-21', v: 520, t: '2026-08-22' },
    { m: 'agronomy_visits', s: '2025-10-01', e: '2025-10-31', v: 50, t: '2025-11-02' },
    { m: 'agronomy_visits', s: '2026-10-01', e: '2026-10-31', v: 60, t: '2026-11-02' },
  ]);

  it('words small numbers as counts, and visits in percent', () => {
    const cards = Object.fromEntries(yearCards(ds).map((c) => [c.id, c]));
    expect(cards.participants).toMatchObject({ value: 214, when: '2026 count', change: { tone: 'up', text: '38 more than in 2025' }, note: null });
    expect(cards.workshops).toMatchObject({ value: 3, change: { tone: 'up', text: '1 more than by this date in 2025' } });
    expect(cards.seeds.value).toBeCloseTo(520);
    expect(cards.seeds.change).toEqual({ tone: 'up', text: '140 kg more than by this date in 2025' });
    expect(cards.visits.value).toBeCloseTo(60);
    expect(cards.visits.change).toEqual({ tone: 'up', text: '20% more than the same dates in 2025' });
    expect(countDiff(3, 3)).toBe('the same as');
    expect(countDiff(2, 5)).toBe('3 fewer than');
  });

  it('gives workshop changes as counts, with no thin-figures note', () => {
    const c = periodChange(ds, ['agronomy_workshops'], [d('2026-01-01'), d('2026-12-16')], [d('2025-01-01'), d('2025-12-16')]);
    expect(c).toMatchObject({ a: 3, b: 2, sparse: true });
    expect(thinNote(c, 'this year', 'last year')).toBeNull();
    expect(countChange(3, 2)).toEqual({ text: '+1', tone: 'up' });
    expect(countChange(2, 2)).toEqual({ text: 'same', tone: 'same' });
    expect(countChange(1, 4)).toEqual({ text: '−3', tone: 'down' });
  });

  it('shows last year’s count until this year is counted', () => {
    const cards = yearCards(dataset([count(2025, 176)], '2026-03-01'));
    expect(cards[0]).toMatchObject({ value: 176, when: '2025 count', change: null, note: 'Not counted yet for 2026. Participants are counted once a year.' });
  });

  it('titles the running totals by the year so far against the same dates last year', () => {
    const ctx = makeViewContext(ds, d('2026-01-01'), d('2026-12-16'), 'week', 'cumulative', { mode: 'yoy', focus: 'range' }, theme);
    expect(soFarTakeaway(ctx, 'agronomy_workshops', 'workshops')).toBe('3 workshops so far in 2026, 1 more than by this date last year');
    expect(soFarTakeaway(ctx, 'agronomy_seeds', 'of seed returned', ' kg')).toBe('520 kg of seed returned so far in 2026, 140 kg more than by this date last year');
  });
});

describe('reading the agronomy questions', () => {
  const BASE = FORM_HEADER.filter((h) => h !== 'Anything else to share?');
  const live = BASE.map((h) => h.replace(/^(Starting|Ending) Date \d+$/, '$1 Date').replace(/^Column 33$/, ''));
  const at = (title: string, nth = 1) => {
    let seen = 0;
    return live.findIndex((h) => h === title && ++seen === nth);
  };
  const row = (cells: [number, Cell][]) => {
    const r: Cell[] = live.map(() => null);
    r[0] = '2026-11-24T09:00:00';
    r[1] = 'Farm Lead';
    for (const [i, v] of cells) r[i] = v;
    return r;
  };
  const plainStart = 'Starting Date\nInput the MONTH / DAY / YEAR  ';
  const plainEnd = 'Ending Date\nInput the MONTH / DAY / YEAR  ';

  it('reads participants from their own dates, and old reports from the dates now under workshops', () => {
    const r = runPipeline(
      {
        header: live,
        rows: [
          row([[at('Number of Agronomy Program Participants'), 214], [at('Starting Date', 10), '2026-01-01'], [at('Ending Date', 10), '2026-12-31']]),
          row([[at('Number of Agronomy Workshops'), 1], [at('Starting Date', 4), '2026-09-09'], [at('Ending Date', 4), '2026-09-09']]),
          row([[at('Number of Agronomy Program Participants'), 122], [at('Starting Date', 4), '2025-04-01'], [at('Ending Date', 4), '2025-04-05']]),
          row([[at('Number of kg of seeds returned'), 520], [at(plainStart), '2026-08-10'], [at(plainEnd), '8/21/2026']]),
          row([[at('Number of home/farm visits'), 84], [at(plainStart, 2), '2026-10-01'], [at(plainEnd, 2), '2026-10-31']]),
        ],
      },
      opts,
    );
    expect(r.facts.map((f) => [f.m, f.s, f.e, f.v])).toEqual([
      ['agronomy_participants', '2026-01-01', '2026-12-31', 214],
      ['agronomy_workshops', '2026-09-09', '2026-09-09', 1],
      ['agronomy_participants', '2025-04-01', '2025-04-05', 122],
      ['agronomy_seeds', '2026-08-10', '2026-08-21', 520],
      ['agronomy_visits', '2026-10-01', '2026-10-31', 84],
    ]);
    expect(r.issues.filter((i) => i.type === 'assumed_dates').map((i) => i.row)).toEqual([4]);
    expect(r.issues.filter((i) => i.type === 'long_span')).toEqual([]);
    expect(r.unmappedColumns).toEqual([]);
    expect(r.issues.filter((i) => i.type === 'missing_column')).toEqual([]);
  });

  it('accepts a count given for the year ahead, but still catches a typo year', () => {
    const early = { ...opts, today: '2026-02-16' };
    const ok = runPipeline({ header: live, rows: [row([[at('Number of Agronomy Program Participants'), 214], [at('Starting Date', 10), '2026-01-01'], [at('Ending Date', 10), '2026-12-31']])] }, early);
    expect(ok.facts).toHaveLength(1);
    const typo = runPipeline({ header: live, rows: [row([[at('Number of Agronomy Program Participants'), 214], [at('Starting Date', 10), '2026-01-01'], [at('Ending Date', 10), '2062-12-31']])] }, early);
    expect(typo.facts).toHaveLength(0);
    expect(typo.issues.map((i) => i.type)).toContain('date_out_of_range');
  });

  it('keeps a count whole when it runs across DATA_START', () => {
    const r = runPipeline(
      { header: live, rows: [row([[at('Number of Agronomy Program Participants'), 214], [at('Starting Date', 10), '2026-01-01'], [at('Ending Date', 10), '2026-12-31']])] },
      { ...opts, dataStart: '2026-07-27' },
    );
    expect(r.facts.map((f) => [f.s, f.e, f.v])).toEqual([['2026-07-27', '2026-12-31', 214]]);
  });

  it('flags a seed return whose ending date was typed as text', () => {
    const clean = runPipeline(makeFakeSheet({ today: '2026-12-16' }), opts);
    const seeds = clean.facts.filter((f) => f.m === 'agronomy_seeds');
    expect(seeds.map((f) => f.v).sort((a, b) => a - b)).toEqual([140, 165, 380, 520]);
    const typed = seeds.find((f) => f.v === 380)!;
    expect(clean.issues).toContainEqual(expect.objectContaining({ row: typed.row, type: 'assumed_dates', metric: 'agronomy_seeds' }));
    const ds = buildDataset(toPublicPayload(clean, { email: '', isManager: false }, '2026-12-16'));
    const a = agronomyStory(ds, d('2026-12-16'));
    expect(a.seeds?.kg).toBeCloseTo(825);
    expect(a.participants?.value).toBe(214);
    expect(participantYears(ds)).toEqual([
      { year: 2025, value: 152 },
      { year: 2026, value: 214 },
    ]);
  });
});
