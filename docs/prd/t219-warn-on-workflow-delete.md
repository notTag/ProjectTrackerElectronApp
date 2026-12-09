# Ticket #219 — Warn on workflow delete that finished tickets reopen in No Status

## Metadata
- Number: 219
- Title: Warn on workflow delete that finished tickets reopen in No Status
- Labels: ui
- Status: Idea (ready for PRD; tracker not updated from the remote PC)
- Next status: PRD
- Branch: `t219-warn-on-workflow`
- Worktree: `.worktrees/t219`
- Follows: #217 (delete a workflow, PR #249; PRD `docs/prd/t217-delete-workflow.md`)
- Run on: remote PC (WSL2). The tracker database and the orchestrator were not reachable, so the ticket record was not changed and no messages were sent.
- Filled in: 2026-12-08

## Context
- #217 added **Delete** to every workflow row in the Workflows modal except Development Workflow. Deleting moves tickets whose lane no remaining workflow has to No status (`unassigned`). The `tickets_closed_at_on_move` trigger then clears their `closed_at`, so finished tickets in a workflow-only Done-style lane count as open work again.
- The user accepted this behaviour as long as the delete confirm warns about it.
- The confirm is the `title` tooltip on the row's **Delete** button and on the ✓ confirm button that replaces it. Both use `deleteTitle(workflow)` (`src/components/WorkflowsModal.vue:149`), built from `ticketsSentence(ticketCount)` (`:143`):
  - Tickets: `Delete <name>? N ticket(s) sit in its lanes; any in lanes no other workflow has move to No status.`
  - No tickets: `Delete <name>? No tickets sit in its lanes.`
  - Active workflow: adds ` The board switches to Development Workflow first.`
  - Agents running: `workflowBlockedTitle('Deleting a workflow', …)` (not changed here).
- `N` comes from `ticketCountOf(workflow.id)` → `workflowTicketCount` (`src/shared/board.ts`). It counts every ticket in the workflow's lanes, including ones in shared lanes that won't move (#217 decision 4).
- The No status lane is named by `UNASSIGNED_LANE_NAME = 'No status'` (`src/shared/board.ts:241`). The rest of the UI uses that spelling.
- The current text is asserted in `src/components/WorkflowStoreSection.test.ts` (`describe('WorkflowsModal delete buttons')`, around lines 165–186). `feature-map.md:287` describes the tooltip.

## Proposed text
- Tickets: `You are deleting <name>. N ticket(s) sit in its swimlanes. Those in swimlanes no other workflow has will appear in the "No status" swimlane after deletion, and finished ones will count as open again. Tickets in shared swimlanes stay where they are.`
- No tickets: `You are deleting <name>. No tickets sit in its swimlanes.`
- Active workflow: append ` The board switches to Development Workflow first.` to either variant.

## Acceptance criteria
- The Delete and ✓ tooltips read as in **Proposed text**. The wording follows the ticket's example ("You are deleting <name>. Tickets in its swimlanes that no other workflow has will appear in the "No status" swimlane after deletion, and finished ones will count as open again.").
- The scope stays accurate: only tickets in lanes no other workflow has move. Tickets in shared lanes keep their lane, and the text says so.
- The zero-ticket variant stays, and it doesn't mention No status or reopening.
- The active-workflow sentence "The board switches to Development Workflow first." stays.
- The No status name comes from `UNASSIGNED_LANE_NAME` and isn't hard-coded.
- The agents-running tooltip doesn't change.
- `src/components/WorkflowStoreSection.test.ts` asserts the new text for the tickets, zero-ticket and active-workflow variants. The `"` in the tooltip renders as `&quot;` in the HTML, so the regexes must allow for that.
- `feature-map.md:287` says the tooltip warns that finished tickets moved to No status count as open again.

## Decisions
1. **The warning shows whenever the workflow has tickets.** It doesn't check whether any moved ticket is actually closed or in a lane no other workflow has. That matches #217 decision 4, where the count covers all tickets in the workflow's lanes. Showing an exact count of moved or reopened tickets would be a new feature.
2. **"No status" uses the app's spelling** (`UNASSIGNED_LANE_NAME`), not "No Status" from the ticket title, so the tooltip matches the lane header.
3. **"swimlanes" follows the ticket's example wording.** "lanes" would match the rest of the modal. Either is fine, so the PRD agent can choose.

## Design needed?
No. This only changes tooltip text, with no layout or visual change.

## Out of scope
- Changing the delete behaviour itself, such as keeping `closed_at` or moving finished tickets to the default workflow's Done lane.
- Counting moved or reopened tickets separately in the confirm.
- Turning the inline ✓ confirm into a dialog.

## Open questions
- None.

Open Questions: 0
