# #310 — Swim lane chips in the filter bar

## What
Let a user pick any swim lane in Display settings and get a quick-toggle chip for it in the board's filter bar. Today only **No status** and **GitHub Issues** have one, and they are hard-coded.

## Who
Anyone with a board of many lanes who often shows and hides the same few columns.

## Problem
Showing or hiding any other column takes ⚙ Settings → Display → Swimlane every time. The filter bar has a one-click toggle for two lanes only, and the user can't choose which.

## How it should work
- Display → **Ticket Dashboard** keeps its five checkboxes and gains one per swim lane of the active workflow, in workflow order, labelled with the lane name.
- **No status** and **GitHub Issues** are not repeated in the new list. Their existing checkboxes already control their chips.
- Every new checkbox is off by default, on new and existing boards and for lanes added later.
- Checking a lane adds its chip to the filter bar, after the No status and GitHub Issues chips. Chips follow workflow order, not the order they were checked.
- The chip works like the existing two: label `<lane name> (<ticket count>)`, active while the column is shown, a click shows or hides the column, tooltip `Show/Hide the <lane name> column`.
- The count is every ticket in the lane, ignoring the other filters, as on the existing chips.
- Checking or unchecking a lane never changes whether its column is shown. A column left hidden can be shown again from Display → Swimlane.
- Renaming a lane renames its chip and checkbox. Deleting a lane removes both, with no error.
- Switching workflow shows the chips picked for that workflow's lanes. Switching back brings the earlier ones back. Picks are saved by lane id, so workflows with the same lane id (a clone and its original) share that pick.
- Choices are saved per user, per board, like the other Display settings, and survive a restart.

Two different things share similar names: the Swimlane section shows or hides the **column**; the new list shows or hides the **chip**. The UI has to make that clear (see Design).

## Implementation
1. `src/shared/preferences.ts`
	- Add `laneFilterChipIds: string[]` to `BoardPreferences`, default `[]` in `createDefaultBoardPreferences`. It is a shown list, so lanes added later start off.
	- Add `toggleLaneFilterChip(preferences, laneId)` using the existing `toggleInList`.
	- No migration: `getBoardPreferences` fills missing keys from the defaults, and preferences are stored as JSON. `BOARD_FILTER_CONTROLS` and its ids stay as they are.
2. `src/components/board/boardContext.ts`: add one computed for the lanes that can have a chip, `laneColumns` minus `UNASSIGNED_LANE_ID` and `GITHUB_IMPORT_LANE_ID`. Both components below use it. `laneColumns` already holds only the active workflow's lanes, in order.
3. `src/components/board/BoardFilters.vue`: after the existing chips, render those lanes whose id is in `laneFilterChipIds`. Share the existing chip button markup rather than copying it. `columnToggleControl` maps every lane except No status to `githubIssues`, so the new chips must not go through it, or hiding the GitHub Issues chip would hide them all.
4. `src/components/board/DisplaySettings.vue`: render the checkbox list in the Ticket Dashboard section. Toggling saves the preference only. No `filterControlHidden` event is needed, since a chip holds no filter to clear.
5. `feature-map.md`, sections 3.3 and 3.5: describe the lane chips, the off default and the preference key. No ticket numbers in that file.

Ids of deleted lanes, or of lanes in another workflow, stay in the saved list and are skipped at render. Don't prune them: pruning on a workflow switch would lose the other workflow's choices. `hiddenLaneIds` works the same way.

## Tests
- `src/shared/preferences.test.ts`: default is `[]`; preferences saved without the key load as `[]`; toggling adds then removes the id and leaves `hiddenLaneIds` unchanged.
- `src/components/board/DisplaySettings.test.ts`: lists the active workflow's lanes unchecked, without No status or GitHub Issues; checking one saves its id. The mocked context needs the new fields.
- New `src/components/board/BoardFilters.test.ts`: only picked lanes get a chip, in workflow order; an unknown id renders nothing; a click toggles that lane's column; hiding the GitHub Issues chip leaves lane chips in place.
- `electron/storage/stateRepository.test.ts` already covers saving preferences across a reopen. No new test there.
- `bun run test` and `bun run typecheck` pass.
- In the running app, on an isolated database copy: pick two lanes, toggle their columns, switch workflow and back, restart.

## Acceptance criteria
- [ ] The five existing Ticket Dashboard checkboxes behave as before, with the same defaults and ids
- [ ] Ticket Dashboard lists every other lane of the active workflow, in order, all off by default on new and existing boards
- [ ] Checking a lane adds its chip; unchecking removes it; neither changes the column's visibility
- [ ] The chip shows the lane name and ticket count, is active while the column is shown, and toggles the column
- [ ] Hiding the No status or GitHub Issues chip does not affect lane chips
- [ ] Switching workflow and back keeps the picks; workflows with the same lane id share that lane's pick
- [ ] A deleted lane's chip and checkbox disappear without error
- [ ] Choices survive a restart, per board
- [ ] `feature-map.md` matches the new behavior

## Out of scope
- The Swim lane filter dropdown
- Reordering chips separately from lanes
- A separate chip list per workflow
- Select all / clear all for the new list

## Design
Design 1: `Design/t310-swim-lane-chips.html`, attached to the ticket as "Design 1". It uses the app's real CSS, and its `<style>` block marks the proposed CSS. Stitch (project 11619235795664756494) timed out without producing a screen. Where this section differs from the implementation notes, this section wins.

- **Lane list:** a group inside Ticket Dashboard, below the five existing checkboxes, using `card-field-list`. Heading "Swim lane chips" in `<strong>`, not an `eyebrow`, so it doesn't read as a new section. Directly under it, a `field-hint`: "Adds a button to the filter bar that shows or hides the lane's column." Heading and hint share one wrapper; the list gets `aria-labelledby` pointing at the heading.
- **Telling it apart from Swimlane:** chip rows show the lane name only, Swimlane rows keep `(<count>)`. The Swimlane tooltip changes from "Show/Hide Swimlane's" to "Show/Hide columns on the board".
- **No lanes to list:** heading, hint and list are not rendered.
- **Chips:** the existing `secondary` button, `active` ring, hover and tooltip, after No status and GitHub Issues.
- **Long names:** the name goes in a `.lane-chip-name` span: `display: inline-block; max-width: 24ch; overflow: hidden; text-overflow: ellipsis; vertical-align: bottom`. The count sits outside the span so it always shows. The tooltip has the full name.
- **Many chips:** they wrap to more rows. No scrolling and no "more" menu.
- **Search box:** `.filter-query` changes from `flex: 0 1 320px` to `flex: 1 1 180px; max-width: 320px`. Without this, two chips at 1280px push the view switch onto a row by itself. The box is still 320px wide when there is room.
- **No new colors or components.**

## Branch / worktree
- Branch: `t310-add-filters-under`
- Worktree: `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t310`

## Open questions
None
