# PRD — Ticket #209: Auto Run confirm modal grouped into sections

## Context
The Auto Run confirm modal mixes up its settings. The "Ticket agents run on [machine]" picker sits under the Shell line, away from the agent sentence it configures. Only the Orchestrator block has a divider. When Shell = Headless, the Orchestrator block is hidden, so the Agent and Shell lines run together. The fix regroups the modal into three sections with a divider between each.

## Code today (checked 2026-12-04 on `90b4e1e`)
- `src/components/board/AutoRunConfirmModal.vue` template (`:103-176`), top → bottom:
	- `:107` `p#auto-run-confirm-question.auto-run-question`: "Run N separate [Agent] agents with [Model] for N tickets?"
	- `:120` `section.auto-run-orchestrator` (`v-if="!isHeadless"`): eyebrow + Agent / Model / Machine fields
	- `:144` `p.auto-run-question`: Shell select ("Each opens in its own [Shell] tab." / "Each runs [Headless] in the background.")
	- `:154` `p.auto-run-question` > label "Ticket agents run on" + `<MachineSelect v-model="laneMachine">`
	- `:160` `ul.auto-run-machine-overrides` (`v-if="ticketOverrides.length"`)
	- `:163` `<RemotePathField v-for="machineRef in remoteMachinesInRun">`
	- `:169` `p.field-hint` `{{ placementHint }}`
	- `:170` `p.field-hint` "A remote repo path that doesn't exist yet is cloned from origin first." (`v-if="remoteMachinesInRun.length"`)
	- `:171` `p.field-hint.field-error` `v-for="blocker in blockersOutsidePathFields"`
	- `:172` `.modal-actions`
- `src/styles/ticket-modal.css:737` `.auto-run-orchestrator { display:flex; flex-direction:column; gap:10px; margin:12px 0; padding-top:12px; border-top:1px solid var(--color-border); }`
- No test or other file uses `.auto-run-orchestrator`, `.auto-run-question` or `.auto-run-machine-overrides`. Only `BoardView.vue` imports the modal

## Decisions
- Template only. No changes to `<script setup>`. The `confirm()` payload stays the same
- Three sibling `<section class="auto-run-section">` blocks, in this order:
	- Agent: agent sentence (`:107`) → "Ticket agents run on" machine `<p>` → overrides `<ul>` → `RemotePathField` loop → clone hint `<p>`
		- `RemotePathField` also covers the orchestrator's machine when that machine is remote (`remoteMachinesInRun` includes it). Keep the fields in the Agent section anyway. One list of path fields is simpler than splitting them by owner, and the remote-path logic is out of scope
	- Orchestrator: the existing `section` with `class="auto-run-section auto-run-orchestrator"`. Same `v-if`, same contents
	- Shell / placement: Shell `<p>` + `placementHint` `<p>`
		- `placementHint` mentions the lane machine ("… on <machine>"). It stays with Shell because it describes where the run is placed (worktree vs project dir)
- Blockers `<p v-for>` stay outside the sections, directly above `.modal-actions`
- CSS in `ticket-modal.css`:
	- New `.auto-run-section { display:flex; flex-direction:column; gap:10px; }`
	- New `.auto-run-section + .auto-run-section { margin-top:12px; padding-top:12px; border-top:1px solid var(--color-border); }`
	- Remove `margin`, `padding-top`, `border-top`, `display`, `flex-direction` and `gap` from `.auto-run-orchestrator`, so the section rules own spacing and dividers. Delete the rule if nothing is left in it
	- `v-if` leaves only a comment node in the DOM, so the `+` sibling rule still draws the Agent ↔ Shell divider in Headless mode without extra code
	- Check that the `.auto-run-question` `line-height: 2` plus the `<p>` margins don't leave a large gap above each divider. If they do, set `margin: 0` on the `p` elements inside `.auto-run-section` and let `gap` do the spacing

## Acceptance criteria
- [ ] "Ticket agents run on [MachineSelect]" renders directly under the "Run N separate … agents" sentence
- [ ] The per-ticket overrides list, `RemotePathField`(s) and the "cloned from origin" hint render in the Agent section, below the machine picker
- [ ] The Orchestrator section is unchanged (Agent / Model / Machine) and is still hidden when Headless
- [ ] Shell section = Shell select + placement hint
- [ ] Terminal shell: Agent | Orchestrator | Shell, with 2 divider lines
- [ ] Headless: Agent | Shell, with 1 divider line
- [ ] No divider above the Agent section and none below Shell
- [ ] Blockers sit just above Cancel / Run
- [ ] `confirm()` emits the same `AutoRunPicks` (`machine: laneMachine`, `orchestratorMachine` = local when Headless)
- [ ] Light and dark themes both look right. The fields still wrap inside the 560px modal
- [ ] `bun run test` + `bun run typecheck` pass

## Verification
- Run the real app on an isolated DB copy with a throwaway project (CDP recipe). Open Auto Run on a lane that has 2+ tickets
	- Terminal shell → count `.auto-run-section` = 3. Exactly 2 have a computed `border-top-width` of `1px`. The machine `<select>` follows the agent sentence
	- Switch Shell to Headless → count = 2, with 1 divider
	- Give a ticket a machine override → the override `<li>` renders inside the first section
	- Click Run → the launch uses the picked machine, same as before
- Add PR screenshots of the Terminal mode and the Headless mode

## Out of scope
- Renaming labels or changing how pickers behave
- Override and remote-path logic, including which section owns the orchestrator's remote path
- Other modals

## Branch / worktree
- Branch: `t209-auto-run-modal`
- Worktree: `.worktrees/t209`
