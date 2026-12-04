# PRD — Ticket #208: Move Full auto to the modal header as a toggle button

## Problem
Full auto (start the next lane's agent when this lane's agent moves a ticket on) is a checkbox + ⓘ InfoTip row buried in the body of both the Lane settings modal and the Ticket modal. It is a mode switch for the whole lane/ticket, so it belongs in the header next to the other modal-level controls, as a pressed/unpressed button whose state is readable at a glance.

## Need a PRD? Design?
- PRD: yes, short. Touches two modals, CSS, field-visibility wiring, feature-map, and adds the first component tests for these modals
- Design lane: no. Visual precedent already exists (`.prompt-view-toggle button[aria-pressed='true']`), label and hover decisions taken in the ticket. No new layout or iconography

## Code today (verified 2026-12-04 on `90b4e1e`)
- `src/components/board/LaneSettingsModal.vue`
	- `:258-275` header: `.ticket-modal-header` → eyebrow `Swim lane` → `.filter-menu` (eye button `EyeOffIcon`, popover) → Expand
	- `:606-616` body row: `<label v-if="showsLaneField('fullAuto', lane.id)" class="checkbox-label">` checkbox `:checked="Boolean(lane.fullAuto)"` → `editLane(lane, { fullAuto })`, span `#lane-full-auto-label`, InfoTip
	- `editLane` comes from `useBoardContext()` (`:47`), props `{ lane: SwimLane }`
- `src/components/board/TicketModal.vue`
	- `:490-505` header: eyebrow (`#N · Created … · Updated …`) → `.filter-menu` (eye button) → Clone → Expand
	- `:801-812` body row: `<label v-if="!hidesModalField('fullAuto')" class="checkbox-label">` checkbox → `editTicket(ticket, { fullAuto })`, span `#ticket-full-auto-label` "Full auto", InfoTip
	- `:328-330` `showsWhoRunsIt` includes `!hidesModalField('fullAuto')`
	- `editTicket` local wrapper at `:155`, context from `useBoardContext()` (`:93`)
- `src/styles/ticket-modal.css`
	- `:160-164` pressed precedent: `background/border-color: var(--color-accent); color: var(--color-text-on-accent)`
	- `:2210-2230` `.ticket-modal-header` row rules; `src/styles/panels.css:1905` `.ticket-modal-header .filter-menu`
- Tests: `@vue/test-utils` + `happy-dom` installed; only `src/components/PageFind.test.ts` mounts a component today. No modal component tests exist yet

## Requirements
1. Lane modal header: `Full auto` button placed immediately left of the `.filter-menu` (eye) button. Remove body row `:606-616` (checkbox, span, InfoTip)
2. Ticket modal header: same button immediately left of the eye button. Remove body row `:801-812`
3. Button markup (both):
	- `type="button"`, class `full-auto-toggle`, text `Full auto`, no icon
	- `:aria-pressed="Boolean(x.fullAuto)"`
	- `@click="editLane(lane, { fullAuto: !lane.fullAuto })"` / `editTicket(ticket, { fullAuto: !ticket.fullAuto })`
	- No store, IPC, or schema change
4. Styling — one shared rule in `ticket-modal.css`, scoped `.ticket-modal-header .full-auto-toggle`:
	- Off: greyed — muted text + muted border (existing muted tokens), transparent bg. Still clickable, focusable, visible focus ring
	- On (`[aria-pressed='true']`): `var(--color-accent)` bg + border, `var(--color-text-on-accent)` text
	- Same height as the header's icon buttons; must not break the header's wrap behaviour (t94)
5. Hover / a11y text via `title` (native tooltip):
	- Lane: `Full auto: start the next lane's agent when this lane's agent moves a ticket on. Covers every ticket in this lane. A ticket's own Full auto turns it on for that ticket in every lane. Next Lane sets where a ticket moves when its checklist is done.` ("below" dropped — Next Lane is no longer below it)
	- Ticket: `Same as a lane's Full auto, but for this ticket in every lane it enters: when an agent moves this ticket on, the next lane's agent starts on it.`
	- Screen readers: visible text "Full auto" is the accessible name; add `aria-describedby` pointing to a visually-hidden span holding the same text (title alone is not reliably announced). Toggle state comes from `aria-pressed`
6. Field visibility unchanged in meaning:
	- Lane button `v-if="showsLaneField('fullAuto', lane.id)"`
	- Ticket button `v-if="!hidesModalField('fullAuto')"`
	- Field ids/labels in `LANE_MODAL_FIELDS` / `TICKET_MODAL_FIELDS` stay, so saved hide prefs keep working
7. `TicketModal.vue:328-330` `showsWhoRunsIt` drops the `fullAuto` clause (section is Agent | Model | Machine now)
8. Unchanged: card `auto` badge (`TicketCard.vue`), `isFullAuto`, handoff logic, agent prompt text
9. Remove `InfoTip` imports from either modal only if no other usage remains in that file
10. `feature-map.md`: update `:449` (Who runs it group no longer lists Full auto), `:453` (ticket Full auto → header toggle button, hover text), `:538` (lane Full auto → header toggle button), `:539` ("Next Lane select, under Full auto" → reword position), and the header descriptions near `:397-401` (button order left of the eye button). No ticket numbers (feature map is a rebuild spec)

## Tests
- New `src/components/board/LaneSettingsModal.test.ts` and `TicketModal.test.ts` (happy-dom, `@vue/test-utils`), provide a stub board context (`useBoardContext` injection) with spy `editLane` / `editTicket` and field-visibility helpers
	- `fullAuto: false` → button `aria-pressed="false"`; `true` → `"true"`
	- Click → spy called with `(lane|ticket, { fullAuto: !current })`
	- Hidden field → button absent
	- Old body checkbox gone (no `#lane-full-auto-label` / `#ticket-full-auto-label`)
- If mounting the full modal needs too much stubbing, `shallowMount` with child components stubbed is acceptable
- `bun run test` + typecheck green
- Manual: run the app on an isolated DB copy, toggle in both modals, confirm card badge + persisted value

## Out of scope
- Full auto behaviour, handoffs, agent prompt instruction
- Card badge styling
- `NewTicketModal.vue` (has no Full auto)

## Open questions
None.

## Work
- Branch: `t208-move-full-auto`
- Worktree: `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t208`
