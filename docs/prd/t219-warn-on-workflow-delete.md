# Ticket #219 — Warn on workflow delete that finished tickets reopen in No Status

## Metadata
- Number: 219
- Title: Warn on workflow delete that finished tickets reopen in No Status
- Labels: ui
- Status: Development (PRD done 2026-12-08, no design needed)
- Branch: `t219-warn-on-workflow` (already exists; build on it)
- Worktree: `.worktrees/t219` (already exists; work there)
- Follows: #217 (delete a workflow, PR #249; PRD `docs/prd/t217-delete-workflow.md`)
- Filled in: 2026-12-08

## PRD needed?
Yes, but a short one. The code change is small, but the wording has to stay accurate about which tickets move, and three tests and the feature map depend on it.

## What we're building
New wording for the tooltip on the Workflows modal's **Delete** button and its ✓ confirm. The tooltip warns that deleting the workflow moves tickets to the "No status" swimlane and that finished tickets among them will count as open again.

## Who it's for
Anyone who manages workflows in the Workflows modal, usually the board owner tidying up workflows they no longer use.

## Problem it solves
Deleting a workflow (#217) moves tickets in workflow-only swimlanes to No status. The `tickets_closed_at_on_move` trigger then clears `closed_at`, so finished work silently reopens and inflates open-ticket counts and metrics. The current tooltip only says tickets "move to No status". It doesn't mention reopening, so the user can't make an informed choice before confirming. The user accepted the behaviour on condition that the confirm warns about it.

## How it works
1. The user hovers or focuses **Delete** on a workflow row, or the ✓ that replaces it. The tooltip shows the **Proposed text** below.
2. With tickets in the workflow's swimlanes, it says how many there are, that those in swimlanes no other workflow has will appear in "No status", that finished ones will count as open again, and that tickets in shared swimlanes stay put.
3. With no tickets, it only says so.
4. If the workflow is active, the sentence about switching to Development Workflow is appended.
5. While agents are running, the blocked tooltip shows instead, unchanged.
6. Implementation: change `ticketsSentence` and `deleteTitle` in `src/components/WorkflowsModal.vue`. Import `UNASSIGNED_LANE_NAME` from `src/shared/board.ts` for the lane name. Delete behaviour doesn't change.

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
3. **Use "swimlanes", as in the ticket's example.** The user wrote it that way, and user-facing docs (`feature-map.md`) say "swimlanes" too. The modal's other text ("lanes") stays as it is.
4. **Singular/plural**: 1 → `1 ticket sits in its swimlanes`; otherwise `N tickets sit`. This follows the existing `ticketsSentence` rule.

## Design needed?
No. This only changes tooltip text, with no layout or visual change.

## Out of scope
- Changing the delete behaviour itself, such as keeping `closed_at` or moving finished tickets to the default workflow's Done lane.
- Counting moved or reopened tickets separately in the confirm.
- Turning the inline ✓ confirm into a dialog.

## Open questions
- None.

Open Questions: 0
