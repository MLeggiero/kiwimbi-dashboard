import { fmtRange } from '../../shared/dates';
import { participantYears, visitsPerParticipant } from '../lib/agronomy';
import type { Dataset } from '../lib/dataset';
import { fmtInt } from '../lib/format';
import type { ChartTheme } from '../lib/theme.svelte';
import type { ViewContext } from '../lib/view';
import { asParams, bandSeries, baseOption, timeXAxes, tipNote, tipRow, tipTitle, tooltipBase, valueYAxes, type LegendItem } from './common';
import type { ChartResult } from './timeseries';

/**
 * One bar per year: the year's participant count. Participants are counted once a year, so
 * every year with a count is shown, whatever the chart dates.
 */
export function buildParticipantYears(ds: Dataset, theme: ChartTheme): ChartResult {
  const rows = participantYears(ds);
  const color = theme.series[1];
  const change = (i: number) => (i > 0 ? Math.round(rows[i].value) - Math.round(rows[i - 1].value) : null);
  return {
    option: {
      ...baseOption(),
      grid: { left: 4, right: 12, top: 28, bottom: 4 },
      tooltip: {
        ...tooltipBase(theme, 'item'),
        formatter: (p: { dataIndex: number }) => {
          const i = p.dataIndex;
          const c = change(i);
          return tipTitle(String(rows[i].year)) + tipRow(color, 'Participants', fmtInt(rows[i].value)) + (c === null ? '' : tipNote(`${c === 0 ? 'The same as' : `${fmtInt(Math.abs(c))} ${c > 0 ? 'more' : 'fewer'} than`} ${rows[i - 1].year}`, theme.ink3));
        },
      },
      xAxis: { type: 'category', data: rows.map((r) => String(r.year)), axisTick: { show: false }, axisLine: { lineStyle: { color: theme.axis } }, axisLabel: { color: theme.ink3, fontSize: 12 } },
      yAxis: valueYAxes(theme)[0],
      series: [
        {
          id: 'years',
          name: 'Participants',
          type: 'bar',
          barMaxWidth: 64,
          data: rows.map((r) => Math.round(r.value)),
          itemStyle: { color, borderRadius: [4, 4, 0, 0] },
          label: { show: true, position: 'top', color: theme.ink, fontSize: 13, fontWeight: 700, formatter: (p: { value: number }) => fmtInt(p.value) },
          emphasis: { disabled: true },
        },
      ],
    },
    table: { columns: ['Year', 'Participants', 'Change on the year before'], rows: rows.map((r, i) => [String(r.year), Math.round(r.value), change(i)]) },
    legend: [],
    summary: rows.length ? `Agronomy participants counted each year: ${rows.map((r) => `${r.year} ${fmtInt(r.value)}`).join(', ')}.` : 'No agronomy participants counted yet.',
    empty: rows.length === 0,
  };
}

const two = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const fmtTwo = (v: number | null) => (v === null || !Number.isFinite(v) ? '–' : two.format(v));

/** Home and farm visits per participant, per period: is every family being reached? */
export function buildVisitsPerParticipant(ctx: ViewContext): ChartResult & { overall: number | null } {
  const { buckets, theme } = ctx;
  const { visits, people, ratio, overall } = visitsPerParticipant(ctx);
  const color = theme.series[2];
  const prov = ctx.provisionalFrom;
  const legend: LegendItem[] = [{ label: 'Visits per participant', color, kind: 'line' }];
  if (ctx.holidays.some(Boolean)) legend.push({ label: 'School break', color: theme.holiday, kind: 'holiday' });
  return {
    overall,
    option: {
      ...baseOption(),
      grid: { left: 4, right: 12, top: 14, bottom: 4 },
      tooltip: {
        ...tooltipBase(theme),
        formatter: (raw: unknown) => {
          const i = asParams(raw)[0]?.dataIndex ?? 0;
          let html = tipTitle(buckets[i]?.title ?? '');
          if (ratio[i] === null) return html + tipNote('Needs visits reported for the whole period, and participants', theme.ink3);
          html += tipRow(color, 'Visits per participant', fmtTwo(ratio[i]));
          html += tipRow(theme.ink3, 'Home and farm visits', fmtInt(visits[i]));
          html += tipRow(theme.ink3, 'Participants (the year’s count)', fmtInt(people[i]));
          if (prov !== null && i >= prov) html += tipNote('Reports may still be coming in', theme.ink3);
          return html;
        },
      },
      xAxis: timeXAxes(theme, buckets),
      yAxis: valueYAxes(theme, (v) => fmtTwo(v)),
      series: [
        bandSeries(buckets, ctx.holidays, buckets.map(() => false), theme),
        {
          id: 'ratio',
          name: 'Visits per participant',
          type: 'line',
          data: ratio,
          connectNulls: false,
          smooth: 0.3,
          smoothMonotone: 'x',
          symbol: 'circle',
          symbolSize: 7,
          lineStyle: { color, width: 2 },
          itemStyle: { color, borderColor: theme.card, borderWidth: 2 },
        },
      ],
    },
    table: {
      columns: ['Period', 'Home and farm visits', 'Participants (the year’s count)', 'Visits per participant'],
      rows: buckets.map((b, i) => [b.title, visits[i] === null ? null : Math.round(visits[i]!), people[i] === null ? null : Math.round(people[i]!), ratio[i] === null ? null : Math.round(ratio[i]! * 100) / 100]),
    },
    legend,
    summary: `Home and farm visits per agronomy participant, ${fmtRange(ctx.from, ctx.to)}.`,
    empty: ratio.every((v) => v === null),
  };
}
