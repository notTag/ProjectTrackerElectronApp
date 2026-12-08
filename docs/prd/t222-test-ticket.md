# Ticket #222 — test ticket

## Metadata
- Number: 222
- Title: test ticket
- Status: Idea (ready for PRD; tracker not updated from the remote PC)
- Next status: PRD
- Branch: `t222-test-ticket`
- Worktree: `.worktrees/t222`
- Run on: remote PC (WSL2). The tracker database and the orchestrator were not reachable, so the ticket record was not changed and no messages were sent.
- Filled in: 2026-12-05
- Re-run: 2026-12-08 on the remote PC. The details above were already complete; checked them again and made no other change.

## Context
- This ticket checks that a lane agent can run from start to finish on a remote machine. The agent gets the ticket prompt, works in the ticket's worktree, commits, and pushes the branch.
- The tracker database and the orchestrator agent are local to the main machine. A remote run can't reach them, so the remote agent's only output is the pushed branch.

## Acceptance criteria
- An agent launched on the remote PC for #222 starts in the `t222-test-ticket` worktree.
- The agent fills in the ticket's missing details and saves them to this file.
- The agent commits and pushes `t222-test-ticket` to `origin`, and the commit is visible on the remote.
- The agent does not try to update the tracker database or message the orchestrator from the remote PC.

## Out of scope
- Syncing ticket fields or status from the remote PC back to the tracker database.
- Messaging the orchestrator from a remote machine.
- Any app code change.

## Open questions
- None.

Open Questions: 0
