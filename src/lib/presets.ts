import { startOfYear } from '../../shared/dates';
import { presetRange as sharedPresetRange, RANGE_PRESETS, type RangePreset } from '../../shared/ranges';
import type { Dataset } from './dataset';

export type Preset = RangePreset | 'custom';

export const PRESETS: { id: Preset; label: string }[] = [
  { id: 'last1w', label: 'Last week' },
  { id: 'last1m', label: 'Last month' },
  { id: 'last3m', label: 'Last 3 months' },
  { id: 'ytd', label: 'Year to date' },
  { id: 'term', label: 'This term' },
  { id: 'lastyear', label: 'Last year' },
  { id: 'all', label: 'All reports' },
  { id: 'custom', label: 'Custom dates' },
];

export function presetRange(p: RangePreset, ds: Dataset): [number, number] {
  return sharedPresetRange(p, ds.today, ds.firstDay, ds.terms);
}

/**
 * The presets worth offering: every one with some days after the first report, except
 * "all" when it is the same as "Year to date" (as it is while reporting began this year).
 * "Last year" is empty when the reports all start this year, so it isn't offered then.
 */
export function availablePresets(ds: Dataset): RangePreset[] {
  const [ytdFrom, ytdTo] = presetRange('ytd', ds);
  return RANGE_PRESETS.filter((p) => {
    if (p === 'term' && !ds.terms.length) return false;
    const [from, to] = presetRange(p, ds);
    if (to < from) return false;
    return p !== 'all' || from !== ytdFrom || to !== ytdTo;
  });
}

/**
 * The story offers "YTD" only once reports reach back to January 1. Until then it would
 * read as a whole year while covering part of one, so it's greyed out there.
 */
export function storyOffersYtd(ds: Dataset): boolean {
  return ds.firstDay <= startOfYear(ds.today);
}

/** The story's only date choices, in order (the dashboard keeps all of PRESETS). */
export const STORY_RANGES: readonly RangePreset[] = ['last1w', 'last1m', 'last3m', 'ytd'];

/** The story's quick ranges that have days after the first report. YTD among them shows greyed out while storyOffersYtd is false. */
export function storyPresets(ds: Dataset): RangePreset[] {
  const offered = availablePresets(ds);
  return STORY_RANGES.filter((p) => offered.includes(p));
}
