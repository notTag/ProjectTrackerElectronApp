# PRD — #215 Generate report (CSV / PDF) from the Metrics settings panel

## Problem
The "completed work by day" report was built by hand once (summary table, line chart, items per day). It should be one click from the app, for any date range, for the current board's project.

## PRD needed? Design needed?
- PRD: yes. New IPC, GitHub pagination, chart rendering, PDF pipeline, file save. Several rules (completion, dating, sprints, empty days) need writing down.
- Design: no. The UI is one button plus a small options form (format, two dates, Generate/Cancel) inside the existing Metrics panel, using the panel's existing styles. The PDF layout is set by the acceptance criteria and the reference output. Skip the Design lane.

## Users and outcome
- The board owner wants a shareable record of shipped work per day/sprint without hand-building it.
- Done = click "Generate report" → pick format + optional range → save dialog → file opens correctly (CSV in a spreadsheet, PDF in Preview).

## Scope
In:
- "Generate report" button in `MetricsPanel.vue` (Settings → Metrics tab, `UiSettingsPanel.vue`).
- Options: format (CSV | PDF, default PDF), start date, end date (both `<input type="date">`, both optional).
- Native save dialog, default name `<project-name>-report-<start|all>_<end|all>.<ext>`.
- CSV (summary rows) and PDF (full report).
- Current board's project only.

Out (from ticket):
- Other formats, multi-project reports, scheduled/automatic generation.
- Web mode (`electron/web/server.ts` runs in plain Node: no `BrowserWindow`, so no PDF). Hide the button when the renderer is on `webBridge`.

## Definitions
- Completed item: a ticket of this project whose current lane has `swim_lanes.closes_ticket = 1`. On this board those lanes are `in-dev` (In Dev Env) and `in-production` (Done), which is exactly the AC rule. The `tickets_closed_at_on_move` trigger keeps `closed_at` non-null for exactly these tickets, so the query is `tickets.closed_at IS NOT NULL`, the same rule `closedTicketMetrics` already uses (`electron/storage/stateRepository.ts:1066`). No lane-name matching, so other boards work too.
- Completion date: `pull_request_merged_at` if set, else `closed_at`. Converted to the **local** calendar day (same local-time choice as `metricWindows` in `electron/metrics.ts`).
- Range filter: inclusive on local days. Unset start = no lower bound, unset end = no upper bound. Start after end → the form shows an inline error and Generate stays disabled.
- PR number for an item: parsed from `tickets.pull_request_url` (`/pull/<n>`); blank when none.
- PRs opened / merged per day: all PRs in the project's GitHub repo (not only ticket-linked ones), by `createdAt` / `mergedAt`, bucketed by local day.
- Sprints: 14-day bands starting at the local date of the project's first commit (`git -C <projectPath> log --reverse --format=%aI` first line; this repo = 2026-06-09 → Sprint 1). Sprint N = `[first + 14(N-1), first + 14N - 1]`. No git history → no bands, chart still draws.

## Report contents
Effective range for chart/title: start = chosen start ?? earliest completed item day; end = chosen end ?? today. No items and no start → title says "No completed items" and the file still writes (tables empty, chart omitted).

### CSV
- Header: `Day,Items,Summary`.
- One row per day with ≥1 item, ascending. Day = `YYYY-MM-DD`. Items = count. Summary = item titles joined with `; `.
- No chart, no total row, no detail section.
- Quote a field when it contains `,`, `"`, CR or LF; double inner `"`. UTF-8, `\n` line endings.

### PDF (Letter, `printBackground: true`)
1. Title: `<project name> — Completed work report` and the range (`Jun 9, 2026 – Dec 4, 2026`, or "All time" when both unset).
2. Line chart (inline SVG, no chart lib):
   - x-axis: every local day in the effective range (days without items = 0). Alternating shaded sprint bands, each labeled `Sprint N · <start> – <end>`. Tick labels thinned to fit.
   - y-axis: count per day, integer ticks from 0.
   - Lines: items completed (blue, solid), PRs opened (orange, solid), PRs merged (red, dashed, square markers; must stay readable without color).
   - Legend naming all three.
   - PR data missing (no GitHub URL, no token, request failed) → draw only the items line and print a note "PR data unavailable: <reason>", reusing the panel's `prUnavailableReason` wording.
3. Summary table: Day | Items | Summary, days with items only, then a **Total** row (sum of items).
4. Details by day: for each day with items, a heading for the day, then one line per item: `#<ticket number> <title> — PR #<n>` (PR part omitted when none).
- All user text (titles, project name) HTML-escaped before going into the generated document.

## Technical design
Rung check: no new dependencies. Plain string CSV, inline SVG, `webContents.printToPDF` (precedent: `scripts/scale-report.mjs:281`, hidden `BrowserWindow` + `data:` URL).

### Pure logic — `src/shared/metricsReport.ts` (unit tested)
- `buildReportData({ items, prsOpened, prsMerged, firstCommitDay, start?, end?, today })` → `{ range, days: [{ day, items[], opened, merged }], sprints[] }`.
- `reportCsv(data)` → string.
- `reportHtml(data, { projectName, prUnavailableReason? })` → full HTML document with inline SVG.
- Local-day helper: `YYYY-MM-DD` from a `Date` via `getFullYear/getMonth/getDate` (no UTC slicing).

### Data
- Repository: new `completedTickets(projectPath)` → `{ number, title, closedAt, pullRequestUrl, pullRequestMergedAt }[]` where `closed_at IS NOT NULL`, guarded by the same membership/archived check as `closedTicketMetrics` so the renderer cannot name another user's project.
- GitHub (`electron/metrics.ts`, new `prDates(owner, repo, fromIso, toIso, requestGithub)`): GraphQL `search(type: ISSUE, first: 100, after: $cursor)` with `repo:o/r is:pr created:<from>..<to>` and a second query with `merged:<from>..<to>`; select `... on PullRequest { createdAt mergedAt }`; follow `pageInfo.endCursor`. GitHub search caps at 1000 results per query → if `issueCount > 1000`, split that query by calendar month and re-run per month. Unbounded start → use the first-commit date (or repo creation) as `from`.
- First commit: `execFile('git', ['-C', projectPath, 'log', '--reverse', '--format=%aI'])`, first line. Failure → no sprints.

### IPC
- `metrics:report` `{ projectPath: string, format: 'csv' | 'pdf', start?: 'YYYY-MM-DD', end?: 'YYYY-MM-DD' }` → `{ path: string } | { cancelled: true }`.
- Validate payload at the boundary (string path, format enum, date regex, start ≤ end); normalize path like `metrics:get`.
- Flow in handler: ask for save path first (instant feedback) → build data → render → write. Cancel → `{ cancelled: true }`. Any error → throw the message, no partial file (write only once the full buffer exists).
- Save path is a new injected dependency next to `pickDirectory` (`electron/ipcHandlers.ts:136`): `pickSavePath(defaultName, extension)`; Electron impl in `main.ts` uses `dialog.showSaveDialog(mainWindow, { defaultPath, filters: [{ name: 'CSV'|'PDF', extensions: [ext] }] })`. PDF rendering is also injected (`renderPdf(html) → Buffer`) so handler tests stay Node-only.
- Add the channel to `src/shared/bridgeApi.ts`, preload (`electron/preload.cts`), and `projectTrackerApi`. Web server: not registered (button hidden).

### UI — `MetricsPanel.vue`
- "Generate report" button → inline options block (radio CSV/PDF, Start, End, Generate, Cancel). No modal.
- While running: button shows "Generating…" and is disabled. Result line: "Saved to <path>" (plain text), cancel is silent, errors shown inline in the panel's existing error style.
- Project = the current board's project (same source the panel already uses for its board row).

## Acceptance criteria (testable)
1. Metrics panel shows "Generate report"; clicking it shows format + start/end + Generate. Hidden in web mode.
2. CSV and PDF both selectable; default PDF.
3. Range: none → all completed items; start only / end only → that side open; both → inclusive.
4. Item set = tickets with `closed_at` set (closes_ticket lanes); date = PR merged date else closed date, local day.
5. Native save dialog with `.csv` / `.pdf` filter and default name; cancel writes nothing.
6. CSV: `Day,Items,Summary` header, one row per non-empty day, titles `; `-joined, correct quoting, no chart.
7. PDF: title + range; chart with sprint bands from first commit, three styled lines, legend; summary table with total; details by day (ticket #, title, PR #).
8. Opened/merged counts from GitHub `createdAt`/`mergedAt`, local days, paginated, >1000 split by month.
9. Empty days: 0 on the chart, absent from tables.
10. No GitHub/token → PDF still generated with items line and "PR data unavailable" note.

## Tests
- `src/shared/metricsReport.test.ts`: local-day bucketing across a UTC midnight; merged-date beats closed-date; open-ended ranges; empty days in chart series but not tables; sprint band math (day 1, day 14, day 15 of a sprint); CSV quoting (comma, quote, newline); HTML escapes titles; total row sum; PR-unavailable note.
- `electron/metrics.test.ts`: `prDates` follows cursors; splits by month when `issueCount > 1000`.
- `electron/ipcHandlers.test.ts`: payload validation rejects bad format/dates/start>end; cancelled save returns `{ cancelled: true }` and writes nothing; foreign project path rejected.
- Manual: run app on isolated DB copy, generate CSV + PDF for this repo, open both.

## Risks
- GitHub search rate limit (30/min for search): month splitting only kicks in past 1000 results; a normal range is 2–4 requests.
- Long ranges make a wide x-axis: chart width fixed to page; thin tick labels, keep sprint labels (abbreviate to `S<N>` if band narrower than label).
- Tickets moved back out of a closes_ticket lane lose `closed_at` (trigger) → drop out of the report. Matches AC ("ticket is in" the lane).

## Branch / worktree
- Branch: `t215-generate-report-csv`
- Worktree: `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t215`
