# Ticket #235: test

## Metadata
| Field | Value |
|---|---|
| Number | 235 |
| Title | test |
| Lane (current) | Idea |
| Next lane | PRD |
| Branch | `t235-test` |
| Worktree | `.worktrees/t235` (on the pc, `/home/nicktag/projects/ProjectTracker/.worktrees/t235`) |
| Base commit | `173ce83` (main, after PR #267) |
| Type | Pipeline smoke test (no product change) |
| Filled in | 2026-12-08 by the Idea lane agent (session `de65dfbd-b0fd-4ed0-a8c2-f388a464ab04`, tab `235-Idea-test · de65dfbd`) |

## Description
The ticket has only the title "test" and no description, so it is treated as a smoke test of the Auto Run swimlane pipeline, not as a product feature. Its job is to check, on the pc (remote) machine:
- An Idea lane agent starts in its own branch and worktree (`t235-test` / `.worktrees/t235`).
- The agent fills in the ticket's metadata and commits and pushes it to the branch.
- The agent reports a Next Lane pick to the orchestrator instead of writing to the tracker database, which can't be reached from the pc.
- The orchestrator moves the ticket and closes the tab.

## Acceptance criteria
- AC1: Branch `t235-test` exists on `origin` and holds this file.
- AC2: The orchestrator receives the completion report (ticket number, current lane, next lane, open-question count) and moves the ticket to PRD.
- AC3: No application code changes.

## Out of scope
- Any change to app behaviour. If this ticket was meant to be a real feature, replace the title and description, and the Idea lane can be rerun.

## Notes from the run
- First run (session `de65dfbd`): `ListAgents` found no orchestrator session reachable, so the start and completion messages couldn't be delivered. The completion report is also written below so it can be picked up from the branch.
- Second run (2026-12-08, session `b36d6f69-1dff-48c8-9d41-062c6d47fe6a`, tab `235-Idea-test · b36d6f69`): the metadata from the first run was checked and kept. The orchestrator session `ClaudeBrain` was reachable on the pc, and the start and completion messages were sent to it.

## Completion report
- Ticket: #235
- Current status: Idea
- Next status: PRD
- Open questions: None

Open Questions: 0
