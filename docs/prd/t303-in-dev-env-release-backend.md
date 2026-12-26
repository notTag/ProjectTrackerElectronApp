# #303 — Release the "In Dev Env" lane from the app backend

## Direction
**Backend code, not a standalone script.** The work lives in the Electron main process. There is no `scripts/release-in-dev.mjs` and no `bun run release:in-dev`. This replaces the script design in the Idea-lane description (and the word "script" in the ticket title).

Source: relayed on 2026-12-26 by the PRD-lane orchestrator from the lead orchestrator, as the user's direction. The PRD agent did not hear it from the user directly.

## What
A release service in the main process that does every mechanical In Dev Env step in a fixed order, resumes where a failed run stopped, and stops at the first failure. The user starts it from the In Dev Env lane and sees what will ship before confirming.

## Who
The maintainer releasing this app, and the In Dev Env orchestrator agent, which stops running the release by hand.

## Problem
An LLM runs the release from `SwimlaneAgentPrompt/In-Dev-Env/AgentOrchestratorPrompt.md` each time: slow, costs tokens, and drifts. It has asked whether to publish the draft, and once ran without `GH_TOKEN`, so the run aborted after the version bump.

## How it works

### 1. Check (read-only)
Returns one row per ticket in `in-dev` for the project: number, title, PR url and state, `ready`, reason.
- PR: `pull_request_url`, else looked up by `branch_name`. State is read live from GitHub, not from the stored `pull_request_state`.
- **Ready** = in `in-dev` and PR merged into `main`, or into a branch that has since reached `main`.
- **Needs you** = `## Open questions` in the description is non-empty and not "None". It is shown as a warning and does not change readiness, as in today's prompt.
- Tickets that are not ready are listed and left out of the batch.

### 2. Release (one batch, one minor version)
| # | Step | Stops when |
|---|---|---|
| 1 | Preflight on the main checkout: clean tree, `git switch main`, `git pull --ff-only`, GitHub token resolves, release credentials pass `scripts/check-release-env.mjs`, at least 1 ready ticket | any check fails; nothing has been bumped |
| 2 | Feature map: each `#N` has a commit on `main` that touches `feature-map.md` and names `#N` in its subject (`#30` must not match `#303`) | any is missing; lists the exact tickets |
| 3 | `mise run release:minor` | non-zero exit |
| 4 | Confirm the `v<version>` tag is on origin, then publish the GitHub release (below) | any request fails |
| 5 | Stamp `version` and move the batch to `in-production` in one transaction | the transaction rolls back |
| 6 | Report version, and per ticket the final lane, PR url and state | |

The clean-tree check comes first, before `git switch`. Tickets never move unless the release is published.

**Publishing (step 4)**, by release id because two drafts can share a tag:
1. Main draft = the one holding `latest-mac.yml`. None found → stop.
2. If it lacks `Project-Tracker-<version>-arm64-mac.zip.blockmap`, upload it from `dist/`.
3. Delete another draft only if it has this exact tag and its only asset is a `.blockmap`. Never touch drafts of other versions (0.6.0 and 0.7.0 leftovers exist today).
4. PATCH the main draft: `draft=false`, `make_latest=true`.

`scripts/ensure-release-draft.mjs` now creates the draft up front, so the split may not occur. Steps 2 and 3 are then no-ops.

### 3. Resume
State comes from git and GitHub; nothing extra is stored. With `V` = `package.json` version on `main`:

| Found | Do |
|---|---|
| Tag `vV` published, tickets in the lane whose merge commit is in the tag | Steps 5–6 only, for those tickets |
| Tag `vV` published, no such ticket | New batch: start at step 1 |
| Tag `vV` exists, not published, `HEAD` is the tag | Never bump. No complete draft → `bun run release`. Then `git push --follow-tags`, steps 4–5 |
| Tag `vV` exists, not published, `main` has moved on | Stop and explain; needs a person |

On a resume the batch is the ready tickets whose PR merge commit is an ancestor of the tag, so a ticket merged later is never stamped with a version it isn't in.

### 4. Trigger and UI (for Design)
- A **Release** action on the In Dev Env lane header, desktop app only. It shows only when the lane id is `in-dev` and the project's `package.json` has a `release` script and a GitHub `build.publish` target.
- It opens a dialog with the Check rows and any blockers. Confirm is disabled while a blocker stands.
- While running: current step, and recent command output. One release at a time; a second start is refused.
- After: the summary, or the failed step with its error and "Run again to resume".
- Closing the dialog does not stop the run. Quitting the app does; the next run resumes.

A person always confirms. Publishing never starts from a timer or from tickets becoming ready.

### 5. Orchestrator prompt
In `SwimlaneAgentPrompt/In-Dev-Env/AgentOrchestratorPrompt.md`:
- Keep polling, the feature-map commit, and closing ticket tabs.
- Push the feature-map commit, so preflight sees it on `main`.
- Replace Release steps 3–5 with: report "ready to release", wait for the tickets to reach `in-production`, then close their tabs.
- Remove its permission to write to the database.

## Design (Design 1: `Design/t303-in-dev-env-release.html`, attached to the ticket as "Design 1")
Stitch generation (project 11619235795664756494) timed out with no screen, so Design 1 is an HTML mock on the app's real CSS. The mock's `<style>` block marks the new CSS. Where this section differs from section 4 above, this section wins. Ticket data in the mock is sample data.

**Lane action**
- A labelled secondary button on its own row under the lane heading, not a third icon: a 260px lane has no room beside ▶ and ⚙, and publishing should not sit one misclick from Auto Run.
- Idle `Release…`. Running `Releasing v0.13.0 · 3 of 6`. Failed `✕ Release stopped · 4 of 6`. It always opens the dialog, and is how you get back to a run after closing it. Running and failed labels last for this app session; after a restart the Check finds the state again.
- Stop `dblclick` and `pointerdown` from reaching the lane (new ticket, lane drag).

**Dialog**
- Reuse `.modal.auto-run-modal.is-two-column` (760px): tickets left, steps right. The same step list is the preview, the progress and the result, so nothing moves between states. The 960px minimum window fits both columns.
- Eyebrow `Release · In Dev Env`. The title carries the state: `Release v0.13.0`, `Releasing v0.13.0`, `v0.13.0 stopped at <step>`, `Resume v0.13.0`, `v0.13.0 is released`, `v0.13.0 can't be resumed`.
- Tickets: `Ships (N)` first, scrolling at 236px because the lane holds 50+ tickets, then `Stays in In Dev Env (N)` with the reason under each row, scrolling the same way. Omit an empty group. Full title in a tooltip when truncated; the PR pill links to the PR.
- Open questions: `⚠ Open questions in the ticket` under the row, and counted in the summary line, since the row may be scrolled out of view.
- Step marks: number = to do, `●` = current, `✓` = done, `✕` = failed, plus elapsed time. Each mark needs an accessible label. Announce step changes with `aria-live="polite"`, not the output.

**States**
| State | Shows | Buttons |
|---|---|---|
| Checking | `Checking N tickets and their pull requests on GitHub…` | Cancel, Release (disabled) |
| Confirm | tickets, steps, `Publishes to everyone on GitHub. This can't be cleanly undone.` | Cancel, `Release v0.13.0` |
| Blocked | red note above the columns listing every blocker, each with its fix | Check again, Cancel, Release (disabled, `aria-describedby` the note) |
| Running | current step, last lines of output, `Keeps running if you close this. Quitting the app stops it.` | Close |
| Failed | red note: what failed, raw error, `Run again to resume`; the summary says what did and did not happen | Close, Run again |
| Resume | steps already done ticked, `Already tagged. Not bumped again` | Cancel, `Resume v0.13.0` |
| Done | tickets moved, link to the GitHub release | Done |
| Needs a person | why it can't resume and what to do | Check again, Close |

- Failed before the tag exists: the summary reads `Nothing was built or published. No tickets moved.` and the button starts from step 1.
- Zero ready tickets is a blocker: `No ticket is ready. Merge a pull request first.`
- The Check only reports blockers it can find without changing anything: dirty tree, token, credentials, zero ready. A failed pull or a missing feature-map entry shows as a failed step 1 or 2, before any version bump.
- Initial focus goes to Cancel, not the publish button. Esc and backdrop click close the dialog and never stop a run.
- Output reuses `.machine-test-console` at 6 lines, following the newest line unless scrolled up.
- No motion beyond the existing modal.

## Implementation notes
- New `electron/release.ts`: pure decisions (readiness, open-questions parsing, resume state, draft selection) plus a runner with injected command, GitHub and repository functions, as `createGithubRequest` does.
- IPC: `release:check`, `release:run`, and a progress event. Use the same sender and project-path checks as other handlers. The renderer sends the project path and, to start, the id of the check the user confirmed; the backend picks commands and tickets. Not offered by the web server.
- Token: `resolveGithubToken` (`electron/github.ts`), passed to children as `GH_TOKEN`. Never log it.
- `createGithubRequest` only does GET and POST with a 10 s timeout. It needs PATCH, DELETE (204, no body), and an asset upload to `uploads.github.com` with a longer timeout.
- Environment: an app opened from Finder has no shell `PATH` or exported Apple credentials. Run `mise` / `bun` through the user's login shell with fixed command strings and no interpolated values. Run the credentials check in that same environment. This is a narrow exception to feature-map 4.5 "never through a shell"; record it there.
- Database: all access goes through `StateRepository` (`docs/storage-seam.md`). Add one method taking project path, ticket ids and version, guarded by `project_path` and `lane_id='in-dev'`, in one transaction. If the affected row count differs from the batch, roll back.
- `hasExternalChanges()` does not see this connection's own write, so send `project-state:external-change` after it.
- Leave `scripts/set-ticket-version.mjs` as is.
- Update `feature-map.md` (lane header, 4.5, 4.6).

## Acceptance
- [ ] Check lists every `in-dev` ticket with PR url, state, ready and reason, and writes nothing.
- [ ] A dirty tree, missing token, missing credentials, zero ready tickets or a missing feature-map entry stops before the version bump, and names the cause.
- [ ] A successful run leaves one published, latest release with zip, dmg, `latest-mac.yml` and blockmap, and no other draft for that tag.
- [ ] Only the batch's `in-dev` rows get the version and move to `in-production`; the board updates without a restart.
- [ ] A failure at any step leaves tickets unmoved. Running again resumes without a second bump.
- [ ] The confirm dialog shows version, tickets and steps before anything runs (replaces `--dry-run`).
- [ ] No standalone release script is added.
- [ ] Tests use fakes for commands and GitHub: readiness, open-questions parsing, each preflight refusal, each resume row, draft selection, and the guarded write and its rollback. No test publishes a real release.

## Out of scope
- Writing feature-map entries (needs judgment; stays with the orchestrator).
- Closing ticket tabs; the polling loop.
- Patch or major releases, other lanes, other projects' release commands.
- Letting an agent start a release without a person confirming.

## Decisions taken here
- **A person starts the release.** The orchestrator agent has no route into main-process code, and publishing can't be undone cleanly. This means the lane no longer releases unattended, as it does today.
- **Next lane: In Development.** Design is done.

## Open questions
None
