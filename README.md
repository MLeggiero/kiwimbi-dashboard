# Kiwimbi Impact

An impact site for Kiwimbi's Kenya programs (the library, teaching and mentoring, school lunches,
skills programs), built as a **Google Apps Script web app**. It reads the "Kiwimbi Kenya Data Submission"
Google Sheet. The story can be public (see *Going public*); the dashboard is for Kiwimbi managers (or,
with one setting, everyone at Kiwimbi), signed in with their Kiwimbi Google accounts.

- **The story** (everyone signed in, or anyone once it is public): photos, short program descriptions and a few clear numbers for
  the last week, month or 3 months, or the year to date (greyed out until reports reach back to January 1;
  for the current round of reporting, from January 1, 2027). Words and photos live in `src/content.ts`.
- **The dashboard** (people in `MANAGER_EMAILS`, or everyone who can sign in when `DASHBOARD_ACCESS` is
  `domain`; they land here and can switch to the story): each page
  opens with highlights in plain words (last week, last month and the year so far, each against the
  period before, with school breaks explained), then one labelled date control and a few explanatory
  charts, each titled with its takeaway ("Ikapolok grew most (+26%)"). Chart options and a "Compare two
  periods" tool are folded away under the dates. Staff and tailoring meals are on the Meals page. Checks
  on the reports themselves (report counts, who reported, rows to fix) are on **Data health** only.

**This repository contains code only. It never contains data, spreadsheet IDs or credentials.**
Anyone can fork it without getting access to anything.

```
 Google Form ──► Google Sheet ("Form Responses")
                      │  read with the owner's permission, inside Google
                      ▼
          Apps Script (this repo, built into Code.js)
          · checks who is asking (the dashboard: Kiwimbi managers only)
          · cleans and checks every row, drops names and links
          · caches the result for a few minutes
                      │
                      ▼
          Dashboard page (index.html) in the viewer's browser
```

## Security model

| Question | Answer |
|---|---|
| Who can open it? | Until the story is public: Google requires sign-in before the page loads, the deployment is limited to **kiwimbi.org accounts**, and the server re-checks every request against `ALLOWED_DOMAIN` / `ALLOWED_EMAILS`. Once it is public (see *Going public*): anyone can read the story at the main link, without signing in, **only while the `PUBLIC_STORY` Script Property is `yes`**; the dashboard, with names and report counts, still needs a Kiwimbi sign-in (`MANAGER_EMAILS` only, unless `DASHBOARD_ACCESS` is `domain`), checked on every request. Either way it fails closed: no visible identity, or no access list configured, means no dashboard. |
| Do viewers need access to the spreadsheet? | No. The script reads the sheet as its owner. After switching over, remove dashboard viewers from the sheet's sharing list. |
| What reaches a viewer's browser? | Numbers, dates and program names only. **No reporter names, per-person IDs, row numbers, photo links or free text.** Story readers (anonymous readers of the public story, and signed-in viewers without the dashboard) get only what the story shows. The dashboard's users also get staff and tailoring meals, the data-check counts (reports used, left out, flagged), targets and "Mentors reporting" (counted on the server for fixed periods, so nobody can rebuild one person's schedule). |
| Who sees names? | The dashboard's users, on the **Data health** page (who reported, rows to fix): addresses in `MANAGER_EMAILS`, or everyone allowed to sign in when `DASHBOARD_ACCESS` is `domain`. Never story readers. Names travel only in the dashboard-only data (`getOpsData`). |
| Downloads | Table views and CSV/PNG downloads are in the dashboard only. |
| Where are the secrets? | In the Apps Script project's **Script Properties** (sheet ID, access lists) and a hashing key the script creates itself. `.clasp.json` (which names your script project) is git-ignored. |
| What guards the repo? | A no-data guard runs **before every commit and push** (git hooks installed by `npm install`), before `npm run push`, and in CI. It blocks spreadsheets, CSV/HAR/PDF files, Drive shortcuts, dashboard exports, credential and key files, Google API keys, document links and bare document IDs. Optionally, put real names and the sheet ID in `~/.kiwimbi-guard-denylist`, **outside the repo**, one per line; the guard then blocks those too, without printing them. Also turn on GitHub secret scanning with push protection for the repository. |
| What keeps it safe to operate? | A standalone script, not one attached to the sheet (otherwise every sheet editor could edit it); a Kiwimbi-owned owner account with 2-step verification; **only managers as editors of the Apps Script project** (its server-side cache holds names); deploy from a trusted computer (no Google credentials in GitHub). |

Only six server functions exist at the top level of `Code.js`. Anything else is private and can't be
called from a browser. `checkSetup` and `installTriggers` run only from the Apps Script editor, by an
account listed in `MANAGER_EMAILS`. `refreshCache` answers only its trigger or signed-in viewers (never
anonymous readers), returns no data, and rebuilds at most once a minute.

## One-time setup (about 30 minutes)

You need Node.js 22 or newer and a **kiwimbi.org Google account** that can view the responses sheet.
That account becomes the script's owner, so ideally use a shared admin or data account rather than a personal one.

1. **Install:** `npm install`
2. **Turn on the Apps Script API** for that account at <https://script.google.com/home/usersettings>.
3. **Sign in clasp** (Google's command-line tool for Apps Script): `npx clasp login`. A browser window opens and you sign in there. The token is stored in your user folder, not in this repo.
4. **Create the script project:**
   ```
   npx clasp create-script --type standalone --title "Kiwimbi Impact" --rootDir dist-gas
   ```
   This writes `.clasp.json` (git-ignored). If you create the project in the Apps Script website instead, copy `.clasp.json.example` to `.clasp.json` and paste the script ID.
5. **Build and upload:** `npm run push`
6. **Add Script Properties:** run `npx clasp open-script`, then open Project Settings, then Script Properties. At minimum:
   - `SHEET_ID`: the long ID in the sheet's address (between `/d/` and `/edit`)
   - `ALLOWED_DOMAIN`: `kiwimbi.org`
   - `MANAGER_EMAILS`: comma-separated addresses that may see the Data health page. **Include the account you
     use for maintenance**, since `checkSetup` and `installTriggers` only run for managers.
7. **Check the setup:** in the editor, choose `checkSetup`, click Run, and approve the permissions (read-only Sheets, your email address, triggers). The log should show only `OK` lines, plus counts. It never prints data.
8. **Keep data fresh:** run `installTriggers` once. It refreshes the cache every 5 minutes.
9. **Deploy:** click Deploy, then New deployment, then Web app. Set Execute as: *Me*; Who has access: *Anyone within kiwimbi.org* (these are also the defaults in `appsscript.json`). Then run `npm run deploy -- <deploymentId>` once (see *Updating*); it prints **the link to share**.
   Share that link, not the bare `/exec` one. It opens Google's sign-in (or account chooser) first, then the
   site as the viewer's kiwimbi.org account. The bare link fails for anyone not already signed in to Kiwimbi
   in that browser: Google says the file "does not exist" and offers no sign-in. With the shared link, people
   can use a browser or Chrome profile signed in to a personal account: they add their Kiwimbi account once
   and stay signed in to both. `npm run link` prints the link again any time.
10. **Test it:**
    - The shared link loads for a kiwimbi.org account.
    - In a private window, the shared link asks you to sign in; a personal Gmail account is refused, a kiwimbi.org one gets in.
    - In a browser signed in to a personal account, the shared link lets you add your Kiwimbi account and then opens the site.
    - A colleague who isn't a manager doesn't see Data health.

## Updating

Each deployment serves a fixed version of the code: uploading new code does **not** change what the link
shows until that deployment is moved to a new version. (A *New deployment* makes a second link and leaves
the old one on the old version; archive extra deployments so there is only one link, or two once the story
is public: see *Going public*.)

One step, once set up:

```
npm run deploy
```

It runs the checks, uploads the code, saves a new version and points the existing deployment at it (both
deployments once the story is public). The first time, pass the deployment ID (from `npx clasp list-deployments`: the part of the link between `/s/`
and `/exec`): `npm run deploy -- <deploymentId>`. It is saved in `.clasp-deployment` (git-ignored) for next
time. If clasp reports `invalid_grant`, run `npx clasp login` and try again.

By hand instead (one deployment only): `npm run push`, then in the Apps Script editor open Deploy, then
Manage deployments, then the pencil icon on the deployment people use. Set Version to *New version* and click
Deploy. Reload open tabs. Once the story is public, use `npm run deploy`: each deployment needs its own
version, because who may open it is saved with the version.

## Going public

The story can be open to anyone, while the dashboard stays behind a Kiwimbi sign-in. That takes two
deployments of the same code:

- **The main deployment**, the one `data.kiwimbi.org` points to, is open to anyone (*Who has access:
  Anyone*). It shows the story, with a **Staff sign in** button at the top and in the footer.
- **A staff deployment**, Kiwimbi accounts only, as before. The button leads there: managers get the
  dashboard; other Kiwimbi accounts see the story, or the dashboard too when `DASHBOARD_ACCESS` is `domain`.

Once:

1. `npm run deploy -- --public`. It creates the staff deployment (its ID is saved in
   `.clasp-staff-deployment`, git-ignored), opens the main deployment to anyone and prints both links. From
   then on, `npm run deploy` updates both. Until step 2, people who aren't signed in still get the sign-in page.
2. In the Apps Script editor, open Project Settings, then Script Properties, and set `PUBLIC_STORY` to `yes`.
   The story is public from the next page load. To take it down, set `PUBLIC_STORY` to `no`: that takes
   effect at once, with no deploy.
3. Make sure `data.kiwimbi.org` points at the **public link** printed by `npm run deploy` (the plain `/exec`
   link). If it points at the sign-in link (`accounts.google.com/AccountChooser…`), visitors are asked to
   sign in first. `npm run link` prints both links again.
4. Test it:
   - In a private window, `data.kiwimbi.org` opens the story without signing in, with the notice about the
     figures at the foot of the page and in the printed report.
   - **Staff sign in** asks for a Kiwimbi account; a manager lands on the dashboard; a personal Gmail account
     is refused.

If the deploy stops with an error about who may open the web app, Kiwimbi's Google Workspace may not allow
sharing outside the organization; an administrator has to allow it first. Every deploy saves two versions,
and Apps Script limits how many a project keeps: if a deploy fails for that reason, delete old versions in the
editor (Project history). Google shows visitors who aren't signed in a grey "This application was created by
a Google Apps Script user" bar; it can't be removed.

## Settings (Script Properties)

| Property | Required | Meaning |
|---|---|---|
| `SHEET_ID` | yes | The responses spreadsheet |
| `ALLOWED_DOMAIN` | yes* | Viewers must sign in with an address at this domain, e.g. `kiwimbi.org` |
| `ALLOWED_EMAILS` | no | If set, only these addresses (plus managers) may view |
| `MANAGER_EMAILS` | yes | May see the dashboard, reporter names, the Data health page and downloads |
| `DASHBOARD_ACCESS` | no | Who gets the dashboard and all its data, Data health and reporter names included. `managers` (the default): `MANAGER_EMAILS` only. `domain`: everyone allowed to sign in (everyone at `ALLOWED_DOMAIN`, or only those on `ALLOWED_EMAILS` when that is set). `checkSetup` and `installTriggers` stay with `MANAGER_EMAILS` either way. Takes effect at the next page load, no deploy |
| `PUBLIC_STORY` | no | `yes` opens the story to anyone, signed in or not (see *Going public*). Anything else, or unset, keeps it to signed-in viewers |
| `RESPONSES_TAB` | no | Default `Form Responses` |
| `NAME_MAP_TAB` | no | Default `Name Mappings` (canonical name in column A, comma-separated variations in B) |
| `TERMS_TAB` | no | Default `Dashboard Terms` |
| `TARGETS_TAB` | no | Default `Dashboard Targets` |
| `DATA_START` | no | `YYYY-MM-DD`. The first day the dashboard covers (the start of the current round of reporting). Earlier reports, rows and issues are left out everywhere; a report that runs across the day keeps only its share from that day on. `checkSetup` reports how many were left out. |
| `CACHE_SECONDS` | no | Default 600 |
| `TIMEZONE` | no | Default `Africa/Nairobi`; defines "today" for year to date |
| `NAME_HASH_KEY` | auto | Created by the script. Don't share it; changing it re-keys the anonymous reporter IDs |

\* Set `ALLOWED_DOMAIN`, `ALLOWED_EMAILS` or both. With neither, only managers get in.

### Optional tabs in the sheet

- **Dashboard Terms**: `Term | Start date | End date` (e.g. `Term 3 2026 | 2026-08-24 | 2026-10-30`).
  Turns on school-break shading, the *This term* range, bars by term, and the notes that explain a
  change when a week or month falls in a school break ("August was mostly a school break").
- **Dashboard Targets**: `Metric or program | Year | Target` (e.g. `meals | 2026 | 90000`).
  Adds a target pace line to the *this year vs last year* charts. Keys: `meals` (meals served),
  `library` (library visits), `mentorship` (classes taught), `agronomy_seeds` (kg of seed returned).

## Printing

**Print report** (top of the story; also on the dashboard) prints an impact report for the dates
chosen on the timeline: headline numbers, a short section per program with charts, how the numbers
are counted and the notice about these figures. In the print window choose a printer, or **Save as PDF**. Printing the story with the
browser's own Print command (Ctrl+P / Cmd+P) gives the same report. The charts are vector drawings
in fixed print colors, so they stay sharp and print in color whatever the browser's settings or theme.
On the dashboard, the printer icon prints the page on screen instead. The report is in `src/print/`.

**Notice about these figures.** The story (at the foot of the page) and every printed report (at the end)
carry a notice: the figures are unaudited, for reference only, may be corrected at any time, and are not a
legal or financial statement. It stands on its own: there is no shorter "unaudited" tag elsewhere on the page
or on each printed page (those show only "Kiwimbi · page N of M"). The wording is `DATA_NOTICE` in
`src/content.ts`; have it reviewed before relying on it.

## How the numbers are made

- **Lunches are the three partner schools** (Amagoro, Kidek, Ikapolok). Staff and tailoring meals are
  shown separately on the managers' Meals page and never added to the lunch count.
- **Agronomy is counted by the year.** Participants are counted once a year: the count holds over
  the dates it is given for (the year ahead is allowed) and is never added up, so a year shows its
  count. Workshops (a few a year) and seed returned (after each harvest) are totalled for the year so
  far, and the managers' page compares them only with the same dates last year, never week by week
  or month by month, and gives the change as a count (+10 workshops), not a percentage. The story shows the year's participants, workshops (as sprouts) and seed (as a
  pile that fills up, one color per month the seed came back), with last year's figures until this
  year's first report arrives, whatever dates the timeline shows. Home and farm visits are on the
  managers' Agronomy page only.
- **Activity dates, not submission dates.** Each report covers a date range. Its value is spread evenly across the school days it covers (every day for camps and weekend programs), then added up by week, month or term. A report covering eleven weeks shows as eleven steady weeks, not a one-month spike. Totals never change.
- **No report is not zero.** Weeks without reports are hatched and trend lines break there. School breaks (from the Terms tab) are shaded.
- **The last two weeks are provisional.** Reports usually arrive within a few days, so recent weeks are drawn lighter or dotted.
- **Every row is checked** (`shared/pipeline.ts`):
  - test submissions are dropped
  - reporter names are matched through the Name Mappings tab
  - numbers must be plain numbers (text like "20-25" is rejected, never digit-stripped)
  - impossible or typo dates are rejected
  - missing dates are inferred from the same submission when possible and flagged
  - exact repeat submissions are dropped
  - overlapping reports and likely duplicates are flagged for review

  Managers see every flag, with a link to the row, on the Data health page.
- **If a form question is renamed**, update the matching header in `shared/headers.ts`. The Data health page lists any column the dashboard doesn't recognize.
  Questions that share a title (the plain "Starting Date" / "Ending Date" questions, and the seed and visit
  dates titled "Starting Date, Input the MONTH / DAY / YEAR") are told apart by their order in the sheet,
  so renaming one of them moves every later one: give it a new, unique title and update `shared/headers.ts`
  at the same time.

## Local development

```
npm run dev      # http://localhost:5173 with synthetic data (never real data)
npm test         # unit tests, plus the real Code.js bundle run against simulated Google services
npm run check    # type checks
npm run verify   # guard + check + test + build: run before pushing
```

Local preview options: `?role=viewer` (as a signed-in non-manager), `?role=public` (as an anonymous reader of the public story), `?view=story` (the story, as a manager), `?start=YYYY-MM-DD` (preview a `DATA_START`), `?fail=1` (error state).

The story loads the Kiwimbi logo and most program photos from kiwimbi.org's public media library (no data
is sent; the page sets `no-referrer`). If kiwimbi.org is unreachable, the page shows the name in type and
keeps each photo's space. Photos Kiwimbi supplied that aren't on kiwimbi.org (art, computer lab,
sports, tailoring) are small square crops in `src/assets/programs/`, bundled into the page, saved without camera
or location data.
The synthetic data lives in `dev/fake-sheet.ts` and is stripped from production builds (`npm run build` checks this).

```
server/     Apps Script entry points, access checks, sheet reading, cache
shared/     Metric catalog, form-header mapping, cleaning pipeline, payload builders
src/        Dashboard (Svelte 5 + Apache ECharts), built into one HTML file
dev/        Synthetic sheet + mock server for local development and tests
scripts/    Server build, build checks, no-data guard
tests/      Vitest suites
docs/       PLAN.md, the design and decision record
```

## Troubleshooting

- **"The Google Sheets API service is not enabled" or "Sheets API has not been used in project…":** the script reads the sheet through the Sheets API (read-only), which `appsscript.json` turns on. If Google still reports it off, open the editor, click **+** next to *Services*, choose **Google Sheets API**, click **Add**, and run `checkSetup` again.
- **"Specified permissions are not sufficient to call SpreadsheetApp.openById":** you're running an older build. Run `npm run push`, reload the editor, and try again.
- **"Staff sign in" opens the story again instead of the dashboard:** that account isn't in `MANAGER_EMAILS`
  (the footer says who is signed in), and `DASHBOARD_ACCESS` isn't `domain`. Add the address, or set
  `DASHBOARD_ACCESS` to `domain` to give everyone at Kiwimbi the dashboard.
- **"No access" page for a Kiwimbi colleague:** check `ALLOWED_EMAILS` (if set) and that they're signed in with their kiwimbi.org account. People with several Google accounts in one browser should use a separate browser profile or a private window.
- **A gray "This application was created by a Google Apps Script user" bar:** Google adds this to Apps Script web apps. It can't be removed from inside the app.
- **Numbers look stale:** run `checkSetup` in the editor. It reports whether the refresh trigger is installed.
- **A chart shows a spike or dip that looks wrong:** open Data health and check the rows flagged for that program and week, then fix them in the sheet. Changes appear within about 5 minutes.
