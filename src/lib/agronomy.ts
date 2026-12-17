import { AGRONOMY_PARTICIPANTS } from '../../shared/metrics';
import { dayParts, monthLong, shiftYears, ymdToDay } from '../../shared/dates';
import type { MetricId } from '../../shared/types';
import type { Dataset } from './dataset';
import { fmtInt, fmtOne } from './format';
import { changeText, changeTone } from './highlights';
import { periodNoun, typicalPeriod } from './manager';
import { aggregate, levelStats, measureValue, rangeStats } from './series';
import type { ViewContext } from './view';

// Agronomy: participants (counted once a year), workshops (a few through the year), seed
// returned (kg, once or twice a year, at the end of the harvest season) and home and farm
// visits. Participants, workshops and seed are yearly figures: a year's participants is its
// count (a headcount, never added up), and workshops and seed are added up for the year so far.
// None of them is compared week by week or month by month: the numbers are too small, or come
// once a year.

const P: MetricId = AGRONOMY_PARTICIPANTS;
const SEEDS: MetricId = 'agronomy_seeds';
const WORKSHOPS: MetricId = 'agronomy_workshops';
const VISITS: MetricId = 'agronomy_visits';

export interface YearWindow {
  year: number;
  from: number;
  to: number;
  /** "in 2025", "so far in 2026", or "since July 27, 2026" when reporting began that day. */
  phrase: string;
}

/**
 * The calendar year a yearly figure covers: the year of `to`, up to `to`, or the year before
 * while nothing has been reported yet this year (before the year's count, the first workshop,
 * or the harvest for seed). Never earlier than the first report. Null when neither year has any.
 */
export function yearWindow(ds: Dataset, metric: MetricId, to: number): YearWindow | null {
  const y = dayParts(to).y;
  for (const year of [y, y - 1]) {
    const jan1 = ymdToDay(year, 1, 1);
    const dec31 = ymdToDay(year, 12, 31);
    const from = Math.max(jan1, ds.firstDay);
    const end = year === y ? Math.min(to, dec31) : dec31;
    if (end < from || !rangeStats(ds, [metric], from, end).coveredDays) continue;
    const since = from > jan1 ? `since ${monthLong(dayParts(from).m)} ${dayParts(from).d}, ${year}` : null;
    return { year, from, to: end, phrase: since ?? (end === dec31 ? `in ${year}` : `so far in ${year}`) };
  }
  return null;
}

/** Calendar years from the first report to today, each clipped to the days with figures. */
function years(ds: Dataset): { year: number; from: number; to: number }[] {
  const out: { year: number; from: number; to: number }[] = [];
  for (let y = dayParts(ds.firstDay).y; y <= dayParts(ds.today).y; y++) out.push({ year: y, from: Math.max(ymdToDay(y, 1, 1), ds.firstDay), to: Math.min(ymdToDay(y, 12, 31), ds.today) });
  return out;
}

/** Each year's participant count (the most reported that year, if it was counted more than once). */
export function participantYears(ds: Dataset): { year: number; value: number }[] {
  return years(ds).flatMap(({ year, from, to }) => {
    const peak = levelStats(ds, [P], from, to).peak;
    return peak === null ? [] : [{ year, value: peak }];
  });
}

/** Kilograms of seed returned in each calendar year with reports. */
export function seedYears(ds: Dataset): { year: number; kg: number }[] {
  return years(ds).flatMap(({ year, from, to }) => {
    const st = rangeStats(ds, [SEEDS], from, to);
    return st.coveredDays ? [{ year, kg: st.total }] : [];
  });
}

/** "3 more than", "the same as", "2 fewer than": small numbers read better as counts than as percentages. */
export function countDiff(a: number, b: number, unit = ''): string {
  const d = Math.round(a) - Math.round(b);
  if (d === 0) return 'the same as';
  return `${fmtInt(Math.abs(d))}${unit} ${d > 0 ? 'more' : 'fewer'} than`;
}

export interface AgronomyStory {
  /** The year's participant count. */
  participants: { value: number; window: YearWindow } | null;
  /** Workshops held so far in the year. */
  workshops: { value: number; window: YearWindow } | null;
  /** Seed returned so far in the year. */
  seeds: {
    kg: number;
    window: YearWindow;
    /** The biggest year's kilograms: sizes the seed pile, so a seed stands for the same amount all year. */
    scaleKg: number;
  } | null;
}

/** The story's agronomy figures: all yearly, for the year of `to` (or the year before, until this year has any). */
export function agronomyStory(ds: Dataset, to: number): AgronomyStory {
  const pw = yearWindow(ds, P, to);
  const peak = pw ? levelStats(ds, [P], pw.from, pw.to).peak : null;
  const ww = yearWindow(ds, WORKSHOPS, to);
  const sw = yearWindow(ds, SEEDS, to);
  let seeds: AgronomyStory['seeds'] = null;
  if (sw) {
    const kg = rangeStats(ds, [SEEDS], sw.from, sw.to).total;
    seeds = { kg, window: sw, scaleKg: Math.max(kg, ...seedYears(ds).map((y) => y.kg)) };
  }
  return {
    participants: pw && peak !== null ? { value: peak, window: pw } : null,
    workshops: ww ? { value: rangeStats(ds, [WORKSHOPS], ww.from, ww.to).total, window: ww } : null,
    seeds,
  };
}

// ------------------------------------------------------------------ the managers' page

export interface YearCard {
  id: string;
  title: string;
  when: string;
  value: number | null;
  unit: string;
  change: { tone: 'up' | 'down' | 'same'; text: string } | null;
  note: string | null;
}

/**
 * The year so far for each agronomy measure, against the same dates last year: participants
 * by the year's count, workshops and seed in plain counts (they are small numbers), and visits
 * in percent.
 */
export function yearCards(ds: Dataset): YearCard[] {
  const y = dayParts(ds.today).y;
  const from = Math.max(ymdToDay(y, 1, 1), ds.firstDay);
  const a: [number, number] = [from, ds.today];
  const b: [number, number] = [shiftYears(from, -1), shiftYears(ds.today, -1)];
  const sinceJan = from === ymdToDay(y, 1, 1);
  const when = sinceJan ? 'This year so far' : `Since ${monthLong(dayParts(from).m)} ${dayParts(from).d}`;
  const tone = (d: number) => (d === 0 ? 'same' : d > 0 ? 'up' : 'down');

  const counts = participantYears(ds);
  const cur = counts.find((c) => c.year === y);
  const prev = counts.find((c) => c.year === y - 1);
  const shown = cur ?? prev;
  const people: YearCard = {
    id: 'participants',
    title: 'Participants',
    when: shown ? `${shown.year} count` : `${y} count`,
    value: shown?.value ?? null,
    unit: 'people',
    change: cur && prev ? { tone: tone(Math.round(cur.value) - Math.round(prev.value)), text: `${countDiff(cur.value, prev.value)} in ${y - 1}` } : null,
    note: cur ? null : `Not counted yet for ${y}. Participants are counted once a year.`,
  };

  const tally = (id: string, title: string, metric: MetricId, unit: string, diffUnit: string): YearCard => {
    const sa = rangeStats(ds, [metric], a[0], a[1]);
    const sb = rangeStats(ds, [metric], b[0], b[1]);
    return {
      id,
      title,
      when,
      value: sa.coveredDays ? sa.total : null,
      unit,
      change: sa.coveredDays && sb.coveredDays ? { tone: tone(Math.round(sa.total) - Math.round(sb.total)), text: `${countDiff(sa.total, sb.total, diffUnit)} by this date in ${y - 1}` } : null,
      note: sa.coveredDays && !sb.coveredDays ? `No ${unit} by this date in ${y - 1} to compare with.` : null,
    };
  };

  const va = rangeStats(ds, [VISITS], a[0], a[1]);
  const vb = rangeStats(ds, [VISITS], b[0], b[1]);
  const vc = va.coveredDays && vb.coveredDays && vb.total > 0 ? va.total / vb.total - 1 : null;
  const visits: YearCard = {
    id: 'visits',
    title: 'Home and farm visits',
    when,
    value: va.coveredDays ? va.total : null,
    unit: 'visits',
    change: vc === null ? null : { tone: changeTone(vc), text: changeText(vc, `the same dates in ${y - 1}`) },
    note: va.coveredDays && !vb.coveredDays ? `No visits by this date in ${y - 1} to compare with.` : null,
  };

  return [people, tally('workshops', 'Workshops', WORKSHOPS, 'workshops', ''), tally('seeds', 'Seed returned', SEEDS, 'kg', ' kg'), visits];
}

/** "214 people in the agronomy program in 2026, 38 more than in 2025". */
export function participantsTakeaway(ds: Dataset): string {
  const counts = participantYears(ds);
  const last = counts.at(-1);
  if (!last) return 'No agronomy participants counted yet';
  const before = counts.find((c) => c.year === last.year - 1);
  const base = `${fmtInt(last.value)} people in the agronomy program in ${last.year}`;
  return before ? `${base}, ${countDiff(last.value, before.value)} in ${before.year}` : base;
}

/** "14 workshops so far in 2026, 3 more than by this date last year". Takes the running-total view. */
export function soFarTakeaway(race: ViewContext, metric: MetricId, noun: string, unit = ''): string {
  const y = dayParts(race.to).y;
  const a = rangeStats(race.ds, [metric], race.from, race.to);
  if (!a.coveredDays) return `No ${noun} so far in ${y}`;
  const b = rangeStats(race.ds, [metric], shiftYears(race.from, -1), shiftYears(race.to, -1));
  const base = `${fmtInt(a.total)}${unit} ${noun} so far in ${y}`;
  return b.coveredDays ? `${base}, ${countDiff(a.total, b.total, unit)} by this date last year` : base;
}

/** "About 84 home and farm visits in a typical month", or the total when there aren't enough settled periods. */
export function countTakeaway(ctx: ViewContext, metric: MetricId, noun: string): string {
  const total = measureValue(ctx.ds, [metric], ctx.from, ctx.to);
  if (total === null) return `No ${noun} reported in this range`;
  const typical = typicalPeriod(ctx, [metric]);
  if (typical === null || typical < 1) return `${fmtInt(total)} ${noun} in this range`;
  return `About ${fmtInt(typical)} ${noun} in a typical ${periodNoun(ctx)}`;
}

/**
 * Home and farm visits per participant in each period: the period's visits over its year's
 * participant count. Only periods the visit reports cover (nearly) in full: a period with a few
 * days of visits would otherwise read as a slump.
 */
export function visitsPerParticipant(ctx: ViewContext): { visits: (number | null)[]; people: (number | null)[]; ratio: (number | null)[]; overall: number | null } {
  const v = aggregate(ctx.ds, [VISITS], ctx.buckets);
  const visits = v.values;
  const counts = new Map(participantYears(ctx.ds).map((c) => [c.year, c.value]));
  const people = ctx.buckets.map((b) => counts.get(dayParts(b.start).y) ?? null);
  const ratio = ctx.buckets.map((_, i) => (people[i] && visits[i] !== null && v.coverage[i] >= 0.9 ? visits[i]! / people[i]! : null));
  let sumV = 0;
  let sumP = 0;
  ratio.forEach((r, i) => {
    if (r === null || ctx.buckets[i].partial) return;
    sumV += visits[i]!;
    sumP += people[i]!;
  });
  return { visits, people, ratio, overall: sumP ? sumV / sumP : null };
}

export function visitsReachTakeaway(ctx: ViewContext, overall: number | null): string {
  if (overall === null) return 'Home and farm visits per participant';
  const word = periodNoun(ctx);
  if (overall >= 0.95) return `Each participant gets about ${fmtOne(overall)} home or farm visits a ${word}`;
  return `About one home or farm visit per participant every ${fmtOne(1 / overall)} ${word}s`;
}
