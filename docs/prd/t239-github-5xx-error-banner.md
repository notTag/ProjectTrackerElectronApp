# PRD: Ticket #239, GitHub 5xx shows a raw IPC error banner

| Field | Value |
|---|---|
| Ticket | #239 |
| Status | PRD |
| Next status | In Development (no design needed: text-only change, existing banner) |
| Labels | bug, github |
| Priority | Medium. Cosmetic + noisy, no data loss, but it reads like the user broke something |
| Effort | About 1–2 hours: 3 source files, 3 test files |
| Branch | `t239-bug-projecttracker-electron` |
| Worktree | `.worktrees/t239` |
| Open questions | 0 |

## What we're building
GitHub server-side failures (HTTP 5xx) get a plain, friendly message, never the raw `Error invoking remote method '…': Error: …` text, and a background pull during an outage stays silent and retries on the next board open.

## Who it's for
Anyone with a board linked to a GitHub repo. GitHub has short outages and degradations; every one of them currently paints a red banner on every board the user opens.

## Problem
When GitHub's API returns 503 (or any 5xx), the board banner shows:

`ProjectTracker/electron-app: Error invoking remote method 'project:fetch-github-issues': Error: GitHub request failed (HTTP 503).`

- It blames nobody useful: a 5xx is GitHub's fault, not a token, network or config problem, but the text gives no hint of that.
- It leaks Electron IPC plumbing into the UI.
- It shows even for the quiet auto-pull on board open, which the user never asked for.
- After that failed auto-pull the project is marked as pulled, so issues don't sync again this launch unless the user clicks the manual import.

## Root cause (checked in code)
1. `electron/githubRequest.ts:52`: every non-ok status without its own branch (only 401/403/404 have one) becomes the generic `GitHub request failed (HTTP <status>).`
2. `src/shared/github.ts:220` `githubErrorMessage`: strips the IPC wrapper only for the offline error (by collapsing to `Offline Mode`). Every other GitHub error reaches the UI with `Error invoking remote method '<channel>': Error: ` intact. Callers: `githubSync.ts:72` (issue pull), `githubSync.ts:169` (`fetchGithub`), `TicketModal.vue:249` (PR refresh in the modal).
3. `src/stores/githubSync.ts:68-72` `pullGithubIssues` catch: `quiet` only swallows offline errors, so a 5xx on board-open auto-pull raises a banner.
4. `src/stores/githubSync.ts:138-144` `autoPullGithubIssues`: marks the project pulled before the fetch and unmarks only on `'offline'`, so a 5xx is never retried this launch.
5. Related, same outage: `src/stores/githubSync.ts:127-128` `refreshBoardPullRequests` stops its per-ticket loop on rate limit or offline, but on a 5xx it keeps going and fails every remaining ticket one by one.

Already in the codebase: `ipcErrorMessage` in `src/components/board/boardFormat.ts:16-19` strips exactly this IPC prefix (used by `SwimlaneStoreSection`, `WorkflowStoreSection`, `ticketImages`). Reuse it; don't write a second regex.

## How it should work

### R1. Friendly 5xx message (main process)
`electron/githubRequest.ts`: before the generic fallback, any `response.status >= 500` throws:

`GitHub is having trouble right now (HTTP <status>). Try again in a while.`

Export the stable part as a constant (e.g. `GITHUB_OUTAGE_MESSAGE = 'GitHub is having trouble right now'`) in `src/shared/github.ts` next to `GITHUB_UNREACHABLE_MESSAGE`, plus `isGithubOutageError(error)` matched by substring, same pattern as `isGithubUnreachableError` (IPC rewraps the message, so substring is required). Range check `>= 500`, not a list of 500/502/503/504: any 5xx is server-side.

### R2. Strip the IPC wrapper for every GitHub error (renderer)
Move `ipcErrorMessage` from `src/components/board/boardFormat.ts` into `src/shared/` (shared code must not import from components); update its existing importers. Then:

```ts
githubErrorMessage = (error) =>
  isGithubUnreachableError(error) ? GITHUB_UNREACHABLE_MESSAGE : ipcErrorMessage(error)
```

This fixes all three callers at once: issue pull, `fetchGithub`, the ticket modal PR error.

### R3. Quiet pull treats a 5xx like offline
`pullGithubIssues` catch: a quiet pull swallows offline **and** outage errors and returns `'offline'` (no new outcome value; `autoPullGithubIssues` already unmarks on `'offline'`, so the next board open retries). Rename the local `isQuietOfflinePull` to something like `isQuietTransientFailure`, and update the `autoPullGithubIssues` comment to say "offline or GitHub outage". Manual import (not quiet) still sets the banner, now friendly.

### R4. Board PR refresh stops on a 5xx
`refreshBoardPullRequests`: also `return` on `isGithubOutageError(error)`. An outage fails every remaining ticket, same as offline.

### Not changing
- 401/403/404/offline messages and behavior.
- No automatic retry/backoff inside `githubRequest`. Add only if 5xx proves frequent.
- No new UI, banner styles or toasts.

## Acceptance criteria
- AC1. Manual import with GitHub returning 503 → banner `<project>: GitHub is having trouble right now (HTTP 503). Try again in a while.`, no `Error invoking remote method` text.
- AC2. Board-open auto-pull with a 5xx → no banner; the next board open retries the pull.
- AC3. 401/403/404/offline messages unchanged (existing tests stay green).
- AC4. No GitHub error banner or ticket-modal error text ever contains `Error invoking remote method`.
- AC5. Board PR refresh stops at the first 5xx instead of hitting every ticket.

## Tests
- `electron/githubRequest.test.ts`: change the `[500, 'tok', …]` case (line 23) to the friendly message; add 503.
- `src/shared/github.test.ts`: `githubErrorMessage` strips the IPC wrapper for a non-offline error (e.g. wrapped 404 text); `isGithubOutageError` true for a wrapped outage message, false for rate limit / not found.
- `src/stores/githubSync.test.ts`: quiet pull with a 5xx → `store.error` stays null and returns `'offline'`; `autoPullGithubIssues` unmarks so a second call fetches again; manual pull with a 5xx → friendly banner without the wrapper.
- Wherever `ipcErrorMessage` lands, its importers still compile (`bun run typecheck` / build).

## Out of scope
- Retry/backoff on 5xx.
- Rewording the 403 rate-limit/scope ambiguity (`githubRequest.ts:49-50` ponytail note).
- Stripping IPC wrappers in non-GitHub error paths (agentRuns etc.).

## Open questions
None.
