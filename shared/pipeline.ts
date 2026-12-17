import { COLUMN_SPECS, HEADER_NAME, HEADER_TIMESTAMP, IGNORED_HEADERS, normHeader, TEACHING_DATES, teachingSpecs } from './headers';
import { BOOKS_SPLIT_FROM, MAX_REPORT_HOURS_PER_DAY, METRIC_BY_ID, PROGRAM_IDS } from './metrics';
import { dayToIso, isoToDay, parseDateCell, weekdayIndex } from './dates';
import { buildNameMap, canonicalName, isTestName } from './names';
import type { CleanResult, Fact, ISODate, Issue, IssueType, MetricId, Submission, Target, Term } from './types';

export type Cell = string | number | boolean | null | undefined;

/** The sheet's contents, with date cells already converted to ISO strings by the server. */
export interface SheetExport {
  header: Cell[];
  rows: Cell[][];
  nameMapRows?: Cell[][];
  termsRows?: Cell[][];
  targetsRows?: Cell[][];
  sheetUrl?: string | null;
}

export interface PipelineOptions {
  today: ISODate;
  timezone: string;
  generatedAt: string;
  /** Maps a canonical reporter name to a stable pseudonymous id. */
  hashName: (canonicalName: string) => string;
  /** Sheet row number of rows[0]. Default 2 (row 1 is the header). */
  firstDataRow?: number;
  /** Reports starting before this date are treated as typos. Default 2024-01-01. */
  minDate?: ISODate;
  /** Reports may end at most this many days after today. Default 7. */
  maxFutureDays?: number;
  /** Spans longer than this are kept but flagged. Default 92. */
  longSpanDays?: number;
  /**
   * Start of the reporting period the dashboard covers (the Script Property DATA_START).
   * Reports that end before it are left out; a report that runs across it keeps only the
   * share for the days on or after it. Rows from before it drop out of the checks too.
   */
  dataStart?: ISODate;
}

const isBlank = (c: Cell) => c === null || c === undefined || (typeof c === 'string' && c.trim() === '');

/**
 * Strict count parser: numbers pass through; text is accepted only when it is plainly a
 * number ("1,500", "12", "7.5", ".5"). Anything else ("20-25", "about 40") is rejected
 * rather than digit-stripped.
 */
export function parseCount(raw: Cell): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) return Number(s.replace(/,/g, ''));
  if (/^(\d+(\.\d+)?|\.\d+)$/.test(s)) return Number(s);
  return null;
}

/**
 * Finds a column by its header. Google Forms can give several columns the same title
 * ("Starting Date"); downloads and tables number the repeats ("Starting Date 2"), the live
 * sheet doesn't. So when "Name N" isn't found as written, use the Nth column titled "Name".
 */
export function findColumn(headerNorm: string[], wanted: string): number {
  const key = normHeader(wanted);
  const exact = headerNorm.indexOf(key);
  if (exact >= 0) return exact;
  const m = /^(.*\S) (\d+)$/.exec(key);
  if (!m) return -1;
  let seen = 0;
  for (let i = 0; i < headerNorm.length; i++) if (headerNorm[i] === m[1] && ++seen === Number(m[2])) return i;
  return -1;
}

export function runPipeline(sheet: SheetExport, opts: PipelineOptions): CleanResult {
  const issues: Issue[] = [];
  const headerNorm = sheet.header.map(normHeader);
  const col = (h: string) => findColumn(headerNorm, h);
  const tsIdx = col(HEADER_TIMESTAMP);
  const nameIdx = col(HEADER_NAME);

  // Teaching columns are found by their header pattern, so a new school needs only a form edit.
  const teaching = teachingSpecs(sheet.header);
  const allSpecs = [...COLUMN_SPECS, ...teaching.specs];
  const specs = allSpecs.map((spec) => ({ spec, def: METRIC_BY_ID[spec.metric], v: col(spec.value), s: col(spec.start), e: col(spec.end) }));
  const missingDates = new Set<string>();
  for (const x of specs) {
    if (x.v < 0) {
      // Newer questions may not be in the sheet yet.
      if (!x.spec.optional) issues.push({ row: null, type: 'missing_column', metric: x.spec.metric, excluded: false, detail: `Column "${x.spec.value}" wasn't found, so ${x.def.label.toLowerCase()} can't be shown.` });
    } else if (x.s < 0 || x.e < 0) {
      const missing = [x.s < 0 ? x.spec.start : null, x.e < 0 ? x.spec.end : null].filter(Boolean).map((h) => `"${String(h).replace(/\s+/g, ' ')}"`);
      const detail = x.spec.school ? `Date column ${missing.join(' and ')} for the teaching contact-hours questions wasn't found.` : `Date column ${missing.join(' and ')} for "${x.spec.value}" wasn't found.`;
      if (!missingDates.has(detail)) issues.push({ row: null, type: 'missing_column', metric: x.spec.metric, excluded: false, detail });
      missingDates.add(detail);
    }
  }
  for (const h of teaching.bad)
    issues.push({ row: null, type: 'header_format', excluded: true, detail: `Column "${h}" looks like a teaching contact-hours question but doesn't read as "Classroom (or Mentorship) Contact Hours (School Level)", with Primary, Junior Secondary or Secondary last. Its values aren't shown.` });

  const bad = new Set(teaching.bad.map(normHeader));
  const known = new Set([...IGNORED_HEADERS, TEACHING_DATES.start, TEACHING_DATES.end, ...allSpecs.flatMap((s) => [s.value, s.start, s.end])].map(normHeader));
  const unmappedColumns: string[] = [];
  sheet.header.forEach((h, i) => {
    const label = String(h ?? '').trim();
    if (label && !known.has(headerNorm[i]) && !bad.has(headerNorm[i])) unmappedColumns.push(label);
  });
  for (const h of unmappedColumns) issues.push({ row: null, type: 'unmapped_column', excluded: false, detail: `Column "${h}" isn't used by the dashboard.` });

  const nameMap = buildNameMap(sheet.nameMapRows ?? []);
  const minDay = isoToDay(opts.minDate ?? '2024-01-01');
  const maxDay = isoToDay(opts.today) + (opts.maxFutureDays ?? 7);
  const longSpan = opts.longSpanDays ?? 92;
  const firstRow = opts.firstDataRow ?? 2;

  let facts: (Fact & { row: number })[] = [];
  const reporters: Record<string, string> = {};
  let submissions: Submission[] = [];
  const rowSubmitted = new Map<number, ISODate | null>();
  const seen = new Set<string>();
  let latest = -Infinity;
  let rowCount = 0;

  sheet.rows.forEach((row, i) => {
    if (!row || row.every(isBlank)) return;
    rowCount++;
    const rowNum = firstRow + i;
    const submitted = tsIdx >= 0 ? parseDateCell(row[tsIdx]) : null;
    rowSubmitted.set(rowNum, submitted);
    const name = nameIdx >= 0 ? canonicalName(row[nameIdx], nameMap) : '';
    if (name && isTestName(name)) {
      issues.push({ row: rowNum, type: 'test_row', excluded: true, detail: 'Test submission, ignored.' });
      return;
    }
    const reporter = name ? opts.hashName(name) : undefined;
    if (reporter) reporters[reporter] = name;
    if (submitted) latest = Math.max(latest, isoToDay(submitted));

    const rowMetrics: MetricId[] = [];
    let rowStart: ISODate | null = null;
    let rowEnd: ISODate | null = null;
    const dated = specs.map((x) => ({ x, start: x.s >= 0 ? parseDateCell(row[x.s]) : null, end: x.e >= 0 ? parseDateCell(row[x.e]) : null }));
    const complete = dated.filter((d) => d.start && d.end);
    // A row with contact hours uses them, not old lesson counts sent alongside.
    const hasHours = dated.some((d) => d.x.spec.school && d.x.v >= 0 && !isBlank(row[d.x.v]));
    const rowHours: RowFact[] = [];

    for (const { x, start: givenStart, end: givenEnd } of dated) {
      if (x.v < 0 || isBlank(row[x.v])) continue;
      const metric = x.spec.metric;
      const flag = (type: IssueType, excluded: boolean, detail: string) =>
        issues.push({ row: rowNum, type, metric, excluded, detail, ...(reporter ? { reporter } : {}) });
      if (x.spec.estimated && hasHours) {
        flag('mixed_teaching', true, `Has both "${x.spec.value}" and teaching contact hours; the teaching contact hours are used.`);
        continue;
      }
      const raw = row[x.v];
      const count = parseCount(raw);
      const value = count === null ? null : count * (x.spec.scale ?? 1);
      if (value === null) {
        flag('non_numeric', true, `"${String(raw).slice(0, 40)}" isn't a plain number.`);
        continue;
      }
      if (value < 0) {
        flag('negative', true, `${count} is negative.`);
        continue;
      }
      // Recover missing dates where the submission makes them clear; flag every assumption.
      const span = x.spec.span ?? x.def.defaultSpanDays;
      let start = givenStart;
      let end = givenEnd;
      let assumption = '';
      if (start && !end) {
        end = dayToIso(isoToDay(start) + span - 1);
        assumption = `No ending date; assumed ${end}.`;
      } else if (!start && end) {
        start = dayToIso(isoToDay(end) - span + 1);
        assumption = `No starting date; assumed ${start}.`;
      } else if (!start || !end) {
        const donor = complete.find((d) => d.x.def.program === x.def.program) ?? complete[0];
        if (donor?.start && donor.end) {
          start = donor.start;
          end = donor.end;
          assumption = `No dates; used the ${donor.x.def.label.toLowerCase()} dates from the same submission.`;
        } else if (submitted) {
          end = submitted;
          start = dayToIso(isoToDay(end) - span + 1);
          assumption = `No dates; assumed it ended on the submission date (${submitted}).`;
        } else {
          flag('missing_dates', true, 'No dates and no submission time.');
          continue;
        }
      }
      if (!start || !end) continue;
      const sd = isoToDay(start);
      const ed = isoToDay(end);
      if (ed < sd) {
        flag('end_before_start', true, `Ends ${end}, before it starts (${start}).`);
        continue;
      }
      // A yearly headcount may be given for the whole year ahead (counted at the start of the year).
      if (sd < minDay || ed > (x.def.kind === 'level' ? maxDay + 366 : maxDay)) {
        flag('date_out_of_range', true, `Dates ${start} to ${end} look like a typo.`);
        continue;
      }
      const loc = x.spec.loc === 'by-date' ? (submitted && submitted >= BOOKS_SPLIT_FROM ? 'main' : undefined) : x.spec.loc;
      const key = [metric, start, end, value, reporter ?? '', loc ?? '', x.spec.school?.label ?? '', x.spec.estimated ? x.spec.value : ''].join('|');
      if (seen.has(key)) {
        flag('duplicate', true, 'Same person, dates and value as an earlier row.');
        continue;
      }
      seen.add(key);
      if (assumption) flag('assumed_dates', false, assumption);
      // A yearly headcount is meant to cover a long stretch.
      if (ed - sd + 1 > longSpan && x.def.kind !== 'level') flag('long_span', false, `One report covers ${ed - sd + 1} days.`);
      const fact: Fact & { row: number } = { m: metric, s: start, e: end, v: value, t: submitted ?? end, row: rowNum };
      if (reporter) fact.r = reporter;
      if (assumption) fact.a = 1;
      if (x.spec.estimated) fact.est = 1;
      if (loc) fact.loc = loc;
      if (x.spec.school) {
        fact.sch = x.spec.school.label;
        fact.site = x.spec.school.site;
        fact.lvl = x.spec.school.level;
        rowHours.push(fact);
      }
      facts.push(fact);
      rowMetrics.push(metric);
      if (!rowStart || start < rowStart) rowStart = start;
      if (!rowEnd || end > rowEnd) rowEnd = end;
    }
    const tooMany = highHours(rowHours);
    if (tooMany) issues.push({ row: rowNum, type: 'high_hours', metric: 'contact_classroom', excluded: false, detail: tooMany, ...(reporter ? { reporter } : {}) });
    submissions.push({ row: rowNum, reporter: reporter ?? null, submitted, metrics: rowMetrics, start: rowStart, end: rowEnd });
  });

  let scope: CleanResult['scope'] = null;
  let rowIssues = issues;
  if (opts.dataStart) {
    const limited = limitToStart(opts.dataStart, facts, issues, submissions, rowSubmitted);
    facts = limited.facts;
    rowIssues = limited.issues;
    submissions = limited.submissions;
    rowCount = limited.rows;
    scope = { start: opts.dataStart, droppedValues: limited.droppedValues, droppedRows: limited.droppedRows };
  }

  flagOverlaps(facts, rowIssues);

  return {
    generatedAt: opts.generatedAt,
    timezone: opts.timezone,
    latestSubmission: Number.isFinite(latest) ? dayToIso(latest) : null,
    rows: rowCount,
    facts,
    reporters,
    issues: rowIssues,
    submissions,
    unmappedColumns,
    terms: parseTerms(sheet.termsRows ?? [], rowIssues),
    targets: parseTargets(sheet.targetsRows ?? [], rowIssues),
    scope,
    sheetUrl: sheet.sheetUrl ?? null,
  };
}

type RowFact = Fact & { row: number };

/**
 * A report whose contact hours average more than MAX_REPORT_HOURS_PER_DAY a school day
 * usually has minutes typed as hours. The values are kept; the row gets a note.
 */
export function highHours(rowHours: Fact[]): string | null {
  if (!rowHours.length) return null;
  const start = rowHours.reduce((a, f) => (f.s < a ? f.s : a), rowHours[0].s);
  const end = rowHours.reduce((a, f) => (f.e > a ? f.e : a), rowHours[0].e);
  let days = 0;
  for (let d = isoToDay(start); d <= isoToDay(end); d++) if (weekdayIndex(d) < 5) days++;
  days = Math.max(1, days);
  const total = rowHours.reduce((a, f) => a + f.v, 0);
  if (total / days <= MAX_REPORT_HOURS_PER_DAY) return null;
  return `Worth a look: ${Math.round(total).toLocaleString('en-US')} teaching contact hours over ${days} school day${days > 1 ? 's' : ''} is more than ${MAX_REPORT_HOURS_PER_DAY} a school day. Minutes may have been typed as hours. The value is still counted.`;
}

/**
 * Keeps only what falls on or after the data start. A report that runs across the start
 * keeps the share of its value for the days from the start on (spread the same way the
 * charts spread it); a headcount keeps its whole count. A row is in scope when its reports reach the start; a row with no
 * usable report (a typo, say) is in scope when it was sent on or after the start. Issues
 * for rows out of scope are dropped as well.
 */
function limitToStart(start: ISODate, facts: RowFact[], issues: Issue[], submissions: Submission[], rowSubmitted: Map<number, ISODate | null>) {
  const startDay = isoToDay(start);
  const lastEnd = new Map<number, number>();
  for (const f of facts) lastEnd.set(f.row, Math.max(lastEnd.get(f.row) ?? -Infinity, isoToDay(f.e)));
  const inScope = (row: number) => {
    const end = lastEnd.get(row);
    if (end !== undefined) return end >= startDay;
    const sent = rowSubmitted.get(row);
    return !!sent && sent >= start;
  };

  let droppedValues = 0;
  const kept: RowFact[] = [];
  for (const f of facts) {
    const s = isoToDay(f.s);
    const e = isoToDay(f.e);
    if (e < startDay) {
      droppedValues++;
      continue;
    }
    if (s >= startDay) {
      kept.push(f);
      continue;
    }
    if (METRIC_BY_ID[f.m].kind === 'level') {
      // A headcount holds on every day it covers, so the part from the start keeps the whole count.
      kept.push({ ...f, s: start });
      continue;
    }
    const mode = METRIC_BY_ID[f.m].activeDays;
    const active = (a: number, b: number) => {
      let n = 0;
      for (let d = a; d <= b; d++) if (mode === 'all' || weekdayIndex(d) < 5) n++;
      return n;
    };
    let total = active(s, e);
    let part = active(startDay, e);
    if (total === 0) {
      // A school report covering only a weekend is spread over all its days.
      total = e - s + 1;
      part = e - startDay + 1;
    }
    if (part === 0) {
      droppedValues++;
      continue;
    }
    kept.push({ ...f, s: start, v: (f.v * part) / total });
  }

  const rows = [...rowSubmitted.keys()];
  const inRows = rows.filter(inScope);
  return {
    facts: kept,
    issues: issues.filter((i) => i.row === null || inScope(i.row)),
    submissions: submissions.filter((s) => inScope(s.row)),
    rows: inRows.length,
    droppedValues,
    droppedRows: rows.length - inRows.length,
  };
}

/**
 * Reports whose dates overlap may count some days twice. Values are kept; each cluster of
 * overlapping reports gets one flag for a person to check, and reports that repeat the
 * same dates and value (from different people) are called out as possible duplicates.
 */
function flagOverlaps(facts: RowFact[], issues: Issue[]) {
  const groups = new Map<string, RowFact[]>();
  for (const f of facts) {
    // Old lesson counts were per mentor; contact hours are per school; books per location.
    const key = f.est || METRIC_BY_ID[f.m].scope === 'reporter' ? `${f.m}|${f.est ? 'est' : ''}|${f.r ?? ''}` : `${f.m}|${f.sch ?? ''}|${f.loc ?? ''}`;
    const list = groups.get(key);
    if (list) list.push(f);
    else groups.set(key, [f]);
  }
  for (const list of groups.values()) {
    list.sort((a, b) => (a.s < b.s ? -1 : a.s > b.s ? 1 : a.row - b.row));
    let cluster: RowFact[] = [];
    let clusterEnd = '';
    for (const f of list) {
      if (cluster.length && f.s <= clusterEnd) {
        cluster.push(f);
        if (f.e > clusterEnd) clusterEnd = f.e;
      } else {
        flagCluster(cluster, issues);
        cluster = [f];
        clusterEnd = f.e;
      }
    }
    flagCluster(cluster, issues);
  }
}

function flagCluster(cluster: RowFact[], issues: Issue[]) {
  // One submission's own values (an old primary and secondary lesson count) aren't overlaps.
  if (new Set(cluster.map((f) => f.row)).size < 2) return;
  const firstRow = new Map<string, number>();
  const distinct: RowFact[] = [];
  for (const f of cluster) {
    const key = `${f.s}|${f.e}|${f.v}`;
    const first = firstRow.get(key);
    if (first === undefined) {
      firstRow.set(key, f.row);
      distinct.push(f);
    } else {
      issues.push({ row: f.row, type: 'possible_duplicate', metric: f.m, excluded: false, detail: `Same dates and value as row ${first}; it may have been reported twice.`, ...(f.r ? { reporter: f.r } : {}) });
    }
  }
  if (distinct.length < 2) return;
  const span = (f: RowFact) => isoToDay(f.e) - isoToDay(f.s);
  const anchor = distinct.reduce((a, b) => (span(b) > span(a) ? b : a));
  const others = distinct.filter((f) => f !== anchor).map((f) => f.row);
  const shown = others.length > 6 ? `${others.slice(0, 5).join(', ')} and ${others.length - 5} more` : others.join(', ');
  issues.push({
    row: anchor.row,
    type: 'overlap',
    metric: anchor.m,
    excluded: false,
    detail: `Dates overlap ${others.length} other report${others.length > 1 ? 's' : ''} (row${others.length > 1 ? 's' : ''} ${shown}); some days may be counted twice.`,
    ...(anchor.r ? { reporter: anchor.r } : {}),
  });
}

/** Optional "Dashboard Terms" tab: Term | Start date | End date. */
function parseTerms(rows: Cell[][], issues: Issue[]): Term[] {
  const terms: Term[] = [];
  for (const r of rows) {
    if (!r || r.every(isBlank)) continue;
    const label = String(r[0] ?? '').trim();
    const start = parseDateCell(r[1]);
    const end = parseDateCell(r[2]);
    if (!label || !start || !end || end < start) {
      issues.push({ row: null, type: 'settings', excluded: true, detail: `Terms tab: couldn't read "${label || '(no name)'}".` });
      continue;
    }
    terms.push({ label, start, end });
  }
  return terms.sort((a, b) => (a.start < b.start ? -1 : 1));
}

/** Optional "Dashboard Targets" tab: Metric or program id | Year | Target. */
function parseTargets(rows: Cell[][], issues: Issue[]): Target[] {
  const targets: Target[] = [];
  for (const r of rows) {
    if (!r || r.every(isBlank)) continue;
    const key = String(r[0] ?? '').trim();
    const year = Number(r[1]);
    const value = parseCount(r[2] as Cell);
    if (!(key in METRIC_BY_ID || PROGRAM_IDS.has(key)) || !Number.isInteger(year) || value === null) {
      issues.push({ row: null, type: 'settings', excluded: true, detail: `Targets tab: couldn't read "${key || '(blank)'}".` });
      continue;
    }
    targets.push({ key, year, value });
  }
  return targets;
}
