# PRD — #260 Ticket modal UI changes

## PRD needed?
Yes, a short one. The change is small (one component, one stylesheet, one test file), but it moves buttons between two areas that behave differently (a collapsible section vs. the always-visible footer). The dev lane needs the exact order, which behavior carries over, and what gets deleted.

## Design needed?
No. The ticket fixes the placement and order, and every button keeps its current look. No new visuals, so the ticket skips the Design lane.

## What we're building
A cleanup of the Ticket modal's agent controls:
1. Remove the raw run command preview (the `Run ⓘ` caption and the `<pre class="agent-command">` box).
2. Move the three run actions (▶ Run, ⏯ Resume, ⌁ Run in <target>) out of the collapsible "Agent completion" section into the modal footer, to the right of Done.

## Who it's for
Anyone who opens a ticket to start or resume its agent, mostly the board owner running lanes by hand next to the orchestrator.

## Problem it solves
- The command preview is a long block of shell-escaped prompt text (`claude --name '248-Idea' 'Instructions: …'\''PRD'\''…`). Nobody reads it in the modal, and it pushes the run buttons further down.
- The run buttons sit inside "Agent completion", a `<details>` section whose open state is remembered (`ticketModalSectionsOpen.agent`). When it's collapsed, you can't run the agent without opening the section first.
- Moving the buttons to the footer makes running the agent a one-click action from any scroll position, in the row where the modal's other actions already are.

## How it should work

### Footer layout (`.modal-actions`, `TicketModal.vue` ~line 1045)
Left to right:

`[🗑 Delete]` ……… `Cancel` · `Done` · `▶ Run` · `⏯ Resume` · `⌁ Run in <target>`

- Delete stays pinned left (`.ticket-delete { margin-right: auto }`), unchanged.
- Resume renders only when `ticketCanResume(ticket)` is true. Otherwise Run in sits right after Run.
- The `openTicketRunInBlocker` hint (`<p class="field-hint field-error">`) renders right below the `.modal-actions` row, still only when the blocker is set.

### Behavior that carries over unchanged
| Button | Disabled when | `title` | Label | Class |
|---|---|---|---|---|
| Run | `store.agentRunning[id] \|\| hasLiveAgentInLane(ticket) \|\| openTicketRunBlocker` | blocker ?? live-agent message ?? `Run <agent> in the background` (see tooltip change) | `Running…` while running, else `▶ Run` | none (primary) |
| Resume | `store.agentRunning[id]` | unchanged | `⏯ Resume` | `secondary` |
| Run in | `openTicketRunInBlocker` | unchanged | `⌁ Run in <target label>` | `secondary` |

Click handlers stay the same: `runTicketAgent`, `resumeTicketAgent`, `openTicketInShell`.

### Tooltip change
The deleted InfoTip held the only explanation of what Run does. Its default (non-blocked) Run tooltip becomes:
`Run <agent> in the background. It can write files but not run shell commands, and saves its output to Last agent run.`
The blocker and live-agent tooltips are unchanged.

### Removals
- `TicketModal.vue`: the `p.field-group-caption` "Run" + `InfoTip`, the `<pre class="agent-command">`, and the `.agent-actions` wrapper.
- `src/styles/ticket-modal.css`: `.ticket-agent .agent-command` (~line 570) and `.ticket-agent .agent-actions` (~line 607). Nothing else uses either class (checked).
- Keep `ticketCommand()`: `openTicketInShell` still uses it. If `InfoTip` has no other user in the template after the edit, drop its import.

### Stays as-is
- The "Last agent run" block (`.ticket-agent-run`) stays in the Agent completion section, right where it is now.
- The rest of the Agent completion section (agent, model, machine, next lane fields).

### Layout at the 960px window minimum (#245)
`.modal-actions` already has `flex-wrap: wrap` and `justify-content: flex-end`. With up to five buttons on the right plus Delete, the row may wrap at 960px when the Run in target label is long. Wrapping is fine. Nothing should overflow the modal or scroll it horizontally. Check by hand at 960px with Resume visible and a long target label (for example "Visual Studio Code").

## Acceptance criteria
- [ ] No `.agent-command` element and no "Run" caption in the Ticket modal.
- [ ] Run, Resume (when resumable) and Run in render inside `.modal-actions`, after Done, in that order.
- [ ] Run, Resume and Run in work and are visible when "Agent completion" is collapsed.
- [ ] Disabled states, labels (`Running…`) and blocker tooltips match the table above.
- [ ] The Run in blocker hint shows under the footer row when set.
- [ ] The Run tooltip mentions background, no shell commands, and Last agent run.
- [ ] `.agent-command` / `.agent-actions` CSS removed. `ticketCommand()` still used by Run in.
- [ ] The footer wraps without overflowing at 960px.
- [ ] `TicketModal.test.ts` covers:
  - no `.agent-command` rendered
  - the run buttons are children of `.modal-actions` and come after Done
  - Resume renders only when `ticketCanResume` is true (one case each way)
- [ ] `bun run test` and `bun run typecheck` pass.

## Out of scope
- Changing what Run, Resume or Run in do, or how the command is built.
- New Ticket and Lane Settings modals.
- Removing or restyling "Last agent run".
- Restyling the run buttons (Run stays primary next to Done; revisit only if it reads as two competing primaries in review).

## Files
- `src/components/board/TicketModal.vue`
- `src/styles/ticket-modal.css`
- `src/components/board/TicketModal.test.ts`

## Branch / worktree
- Branch: `t260-ticket-modal-ui`
- Worktree: `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t260`
