<script lang="ts">
  // Agronomy, counted by the year: participants once a year, workshops and seed returned as
  // running totals for the year against last year (too few to compare week by week), and home
  // and farm visits per period, alone and per participant.
  import { fmtDayShort } from '../../shared/dates';
  import { buildParticipantYears, buildVisitsPerParticipant } from '../charts/agronomy';
  import { buildTimeSeries } from '../charts/timeseries';
  import ChartCard from '../components/ChartCard.svelte';
  import EChart from '../components/EChart.svelte';
  import { countTakeaway, participantsTakeaway, soFarTakeaway, visitsReachTakeaway } from '../lib/agronomy';
  import { currentView, periodWord, raceView, targetFor } from '../lib/current.svelte';
  import type { ECharts } from '../lib/echarts';
  import { raceTakeaway } from '../lib/manager';

  // Farming follows the seasons, not the school year: no school-break shading on these charts.
  const noBreaks = <T extends { holidays: boolean[] }>(v: T): T => ({ ...v, holidays: v.holidays.map(() => false) });
  const ctx = $derived(noBreaks(currentView()));
  const c = $derived(ctx.theme.series);
  const word = $derived(periodWord(ctx));
  const average = $derived(ctx.g === 'week' ? ', with the 4-week average' : ctx.g === 'month' ? ', with the 3-month average' : '');

  const people = $derived(buildParticipantYears(ctx.ds, ctx.theme));

  // Always this year, against the same weeks last year.
  const raceCtx = $derived(noBreaks(raceView(ctx)));
  const lastYear = (legend: { kind: string }[]) => (legend.some((l) => l.kind === 'ghost') ? ', against the same weeks last year' : '');
  const workshopTarget = $derived(targetFor(ctx, 'agronomy_workshops'));
  const workshops = $derived(
    buildTimeSeries({ ctx: raceCtx, title: 'Workshops this year vs last year', series: [{ name: 'Workshops', color: c[0], metrics: ['agronomy_workshops'] }], unit: 'workshops', activeDays: 'all', target: workshopTarget }),
  );
  const seedTarget = $derived(targetFor(ctx, 'agronomy_seeds'));
  const seeds = $derived(
    buildTimeSeries({ ctx: raceCtx, title: 'Seed returned this year vs last year', series: [{ name: 'Seed returned (kg)', color: c[3], metrics: ['agronomy_seeds'] }], unit: 'kg of seed', activeDays: 'all', target: seedTarget }),
  );

  const visitsTitle = $derived(countTakeaway(ctx, 'agronomy_visits', 'home and farm visits'));
  const visits = $derived(buildTimeSeries({ ctx, title: visitsTitle, series: [{ name: 'Home and farm visits', color: c[4], metrics: ['agronomy_visits'] }], unit: 'visits', activeDays: 'all', target: targetFor(ctx, 'agronomy_visits') }));
  const reach = $derived(buildVisitsPerParticipant(ctx));

  let peopleChart = $state.raw<ECharts | null>(null);
  let workshopsChart = $state.raw<ECharts | null>(null);
  let seedsChart = $state.raw<ECharts | null>(null);
  let visitsChart = $state.raw<ECharts | null>(null);
  let reachChart = $state.raw<ECharts | null>(null);
</script>

<div class="grid two">
  <ChartCard
    title={participantsTakeaway(ctx.ds)}
    subtitle="People in the agronomy program, counted once a year. Every year with a count is shown, whatever the chart dates."
    table={people.table}
    empty={people.empty}
    emptyText="No participants counted yet. They are counted once a year."
    chart={peopleChart}
  >
    <EChart option={people.option} height={240} label={people.summary} onready={(ch) => (peopleChart = ch)} />
  </ChartCard>
  <ChartCard
    title={workshopTarget ? raceTakeaway(raceCtx, ['agronomy_workshops'], 'workshops', workshopTarget) : soFarTakeaway(raceCtx, 'agronomy_workshops', 'workshops')}
    subtitle="Always this year: workshops so far from {fmtDayShort(raceCtx.from)}{lastYear(workshops.legend)}{workshopTarget ? ' and the year’s target pace' : ''}. Each step is a workshop."
    legend={workshops.legend}
    table={workshops.table}
    empty={workshops.empty}
    emptyText="No workshops reported yet this year."
    chart={workshopsChart}
  >
    <EChart option={workshops.option} height={240} label={workshops.summary} onready={(ch) => (workshopsChart = ch)} />
  </ChartCard>
</div>

<div class="grid two" style="margin-top:16px">
  <ChartCard
    title={seedTarget ? raceTakeaway(raceCtx, ['agronomy_seeds'], 'kg of seed returned', seedTarget) : soFarTakeaway(raceCtx, 'agronomy_seeds', 'of seed returned', ' kg')}
    subtitle="Always this year: running total of seed returned from {fmtDayShort(raceCtx.from)}{lastYear(seeds.legend)}{seedTarget ? ' and the year’s target pace' : ''}. Seed comes back at the end of the harvest season."
    legend={seeds.legend}
    table={seeds.table}
    empty={seeds.empty}
    emptyText="No seed returned yet this year. Seed comes back at the end of the harvest season."
    chart={seedsChart}
  >
    <EChart option={seeds.option} height={240} label={seeds.summary} onready={(ch) => (seedsChart = ch)} />
  </ChartCard>
  <ChartCard title={visitsTitle} subtitle="Visits to participants’ homes and farms per {word}{average}." legend={visits.legend} table={visits.table} empty={visits.empty} chart={visitsChart}>
    <EChart option={visits.option} height={240} label={visits.summary} onready={(ch) => (visitsChart = ch)} />
  </ChartCard>
</div>

<div style="margin-top:16px">
  <ChartCard title={visitsReachTakeaway(ctx, reach.overall)} subtitle="Home and farm visits for each participant, per {word}: the {word}’s visits divided by that year’s participant count. Is every family being reached?" legend={reach.legend} table={reach.table} empty={reach.empty} chart={reachChart}>
    <EChart option={reach.option} height={220} label={reach.summary} onready={(ch) => (reachChart = ch)} />
  </ChartCard>
</div>
