# PRD — #317 Lane settings modal: actions in a sticky header

## What
Move every action of the Lane settings modal into its header, remove the footer, and pin the header while the settings scroll under it.

## Who it's for
Anyone configuring a board's swim lanes, mostly people editing long prompts, rules and Auto Run settings.

## Problem
The modal is long. Done, Delete lane, Publish and Get update sit at the very bottom, and Full auto, the fields menu and Expand scroll away at the top. Closing or acting on a lane means scrolling to one end.

## How it should work
1. Header controls, in order: "Swim lane" eyebrow · Full auto · fields menu (eye) · Expand · Delete lane · Publish/Update store · Get update · Done. Done is always last. The footer is gone.
2. The header stays flush with the modal's top edge at every scroll position. Body content never shows through or above it.
3. A status line sits under the controls, inside the sticky header, only when there is something to say:
	- Unassigned lane: "This column always exists — it holds tickets with no status."
	- Store result: `laneStoreStatus.error`, else `laneStoreStatus.savedMessage`
	- Unassigned lane with a store message: both show, as they can today
4. Unassigned lane has no Delete, Publish or Get update; it keeps Done.
5. Labels, titles, aria-labels, disabled states and click behavior don't change. Get update still turns into ✓, and blur or Escape cancels it without closing the modal.
6. Controls that don't fit wrap to another row, right-aligned. Nothing clips or scrolls sideways.
7. The fields-menu popover opens above the body and isn't cut off at the modal's sides.

## Implementation
- `src/components/board/LaneSettingsModal.vue`
	- Move the footer's buttons in as direct children of `.ticket-modal-header`, after `ExpandToggle`; drop the `.modal-actions` wrapper (its `margin-top: 18px` is footer spacing)
	- Put the hint and status spans last, in one full-width element (`flex-basis: 100%`), rendered only when it has content
- `src/styles/ticket-modal.css`, new rules under `.lane-modal > .ticket-modal-header` only:
	- `position: sticky; top: -24px; margin: -24px -24px 0; padding: 24px 24px 12px; flex-wrap: wrap`
	- `z-index` above body content; the popover's own `z-index: 10` is then inside the header's stacking context
	- Bottom border, always on. No scroll listener
	- `scroll-padding-top` on the lane modal, at least the wrapped header's height, so Shift+Tab and find don't leave a field hidden under the header

### Traps
- **Use `top: -24px`, not `top: 0` or `24px`.** Chrome measures sticky offsets from inside the scroller's padding. Tested in headless Chrome with a 24px-padded flex scroller: `top: 0` pins 24px below the edge, leaving a gap where content shows; `top: -24px` with the negative margins pins at 0 and doesn't shift on scroll.
- **Background must be opaque.** `.modal` fades its fill with `--ui-alpha-modal`. Use solid `var(--color-surface-raised)` for the header; copying the modal's `color-mix` lets text show through when that setting is below 100.
- **Wrapping will probably be common.** The default modal is 560px wide, leaving 512px for up to seven controls plus the eyebrow, so treat two rows as a normal state. [~85% confidence, estimated; measure in the app]
- `.ticket-modal-header` is shared with TicketModal and NewTicketModal, and `.lane-modal` with the new-lane dialog in `BoardView.vue`. Only the combined selector is safe.

## Design
Design 1: `Design/t317-lane-modal-header.html`, attached to the ticket as "Design 1". It uses the app's real CSS, and its `<style>` block marks the proposed CSS. Stitch (project 11619235795664756494) timed out without producing a screen. Where this section differs from the implementation notes, this section wins.

- **Two rows at 560px:** row 1 is today's header, unchanged. Row 2 is Delete lane · Publish · Get update · Done, right-aligned. From 821px wide everything fits on one row (measured with Republish and Get update showing).
- **One group, not loose buttons:** wrap the moved buttons in `<div class="lane-modal-actions">`, a direct child of the header after `ExpandToggle`. Loose buttons would leave Delete lane next to Expand on row 1. Below 560px the group itself wraps; checked down to 320px with no clipping or sideways scroll.
- **Delete lane apart from Done:** `lane-delete` class with 12px extra right margin, and Publish always sits between them. `.danger` buttons in the group use `--color-destructive`; today `button.secondary` overrides their red.
- **Get update ↔ ✓:** both buttons get `lane-get-update` with `min-width: 116px`, so ✓ appears where the pointer already is and nothing shifts.
- **Status line:** `<div class="lane-modal-status">` last in the header, left-aligned, existing `field-hint` / `field-error` text. Not rendered when empty. Unassigned lane with a store message: hint first, message on the next line.
- **Header:** opaque `--color-surface-raised`, always-on 1px `--color-border` bottom border, no shadow, `z-index: 1`.
- **Fields menu:** it has 17 rows, and inside a pinned header its bottom would be cut off by a short modal with no way to scroll to it. Make it `position: fixed` with CSS anchor positioning (`position-area: bottom span-left`), scrolling inside when the window is too short. Put `anchor-name` on `.filter-menu`, not on the eye button: `TitleTooltip.vue` rewrites the button's inline `anchor-name` on hover.
- **Keyboard:** `scroll-padding-top: 212px`, enough for three rows plus the status line.
- **No new colors, motion or scroll listeners.**

Checked in headless Chrome only. Still to check in the running app: the fixed menu, edge-resize, Shift+Tab, and `--ui-alpha-modal` below 100.

## Acceptance criteria
- [ ] No footer; all actions are in the header in the order above, Done last
- [ ] Header stays at the modal's top edge while scrolling, with no gap or show-through, including with `--ui-alpha-modal` below 100
- [ ] Works collapsed, expanded, after edge-resize, and in a narrow window: controls wrap, no clipping or sideways scroll
- [ ] Fields-menu popover is fully visible above the body
- [ ] Unassigned lane shows its hint and Done, without Delete, Publish or Get update
- [ ] Publish success and failure messages appear in the header without scrolling
- [ ] Get update confirm: click → ✓; blur or Escape cancels and the modal stays open
- [ ] Shift+Tab through the body never leaves the focused field behind the header
- [ ] TicketModal, NewTicketModal and the new-lane dialog look unchanged

## Tests
- `LaneSettingsModal.test.ts`: add one check that Done and Delete lane render inside `.ticket-modal-header`. Its existing header selector (`.full-auto-toggle`) still works, and nothing in it uses `.modal-actions`
- `TicketModal.test.ts` uses `.modal-actions` for its own footer; leave it
- Run the app on an isolated database copy for the sticky, wrap and popover checks; jsdom can't lay them out
- Update `feature-map.md` section 3.9 in the same PR

## Out of scope
- Ticket, New ticket and other dialogs
- New or renamed actions, or changes to what they do
- Previous/next lane arrows (ModalStepZone)
- A shadow that appears only once scrolled

## Open questions
None

## Branch / worktree
- Branch: `t317-swimlane-modal-updates`
- Worktree: `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t317`
