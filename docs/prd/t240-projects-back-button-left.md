# PRD — #240 "← Projects" button left of the project title

## PRD needed?
Yes, a light one. It's a small UI move, but the titlebar's drag/no-drag and flex-shrink rules (#137) make the obvious edit break the layout, so the spec has to say exactly where the button goes.

## What
Move the board titlebar's "← Projects" back button out of the right-hand action cluster and put it at the far left of the titlebar, just right of the macOS traffic lights and just left of the project title.

## Who
Anyone using a board who wants to get back to the projects list. Back navigation is expected top-left (macOS/browser convention), so that's where people look first.

## Problem
Right now "← Projects" sits in the right cluster between the Offline badge and the Workflow picker, mixed in with the board actions (+ Ticket, Pull issues, + Swim lane, ⚙ Settings). It's hard to find, it's in an odd spot for back navigation, and it bulks up an already crowded cluster.

## How it should work
Left to right:
traffic lights · **← Projects** · Project title · Open In · ⌁ Open · … drag gap … · Offline · Workflow · + Ticket · Pull issues · + Swim lane · ⚙ Settings

The label, the `title="Back to projects"` tooltip and `router.push('/')` stay the same.

### Current code (verified)
- `src/components/board/BoardTitlebar.vue:32`: the button sits in the right `.titlebar-actions`, after `<OfflineBadge />` and before `<WorkflowPicker>`.
- `src/components/board/BoardTitlebar.vue:17-29`: `.titlebar-lead` holds the title plus a `.titlebar-actions` div (OpenInPicker + ⌁ Open).
- `src/styles/base.css:56-75`: `.titlebar` is the drag region, with `padding-left: 80px` to clear the traffic lights.
- `src/styles/base.css:77-84`: `.titlebar-lead { display: contents }`, and `.titlebar-lead > .titlebar-actions { flex-shrink: 0; margin-right: auto }`.
- `src/styles/base.css:104-114`: `.titlebar-actions` is the only `no-drag` region, and its children don't shrink.

### Change
1. **Template:** delete the button from the right cluster. Put it first inside `.titlebar-lead`, before `.titlebar-title`, wrapped in its own `<div class="titlebar-actions">`. The wrapper makes it clickable, because a bare button inside the drag region can't be clicked, and it gives the button the standard sizing.
2. **CSS:** the existing selector `.titlebar-lead > .titlebar-actions` would now match the new wrapper too and give it `margin-right: auto`. That would push the title over to the right cluster. Narrow the selector to `.titlebar-lead > .titlebar-actions:last-child` so the auto margin applies only to the Open In group. The new wrapper still needs `flex-shrink: 0` so it keeps its full width. Pick whichever of these is smaller:
   - split the rule: `.titlebar-lead > .titlebar-actions { flex-shrink: 0 }` plus `.titlebar-lead > .titlebar-actions:last-child { margin-right: auto }`, or
   - add a `.titlebar-back { flex-shrink: 0 }` class.
3. Update the `.titlebar-lead` comment at `base.css:73-76`, which currently says the lead group is "title + Open In + ⌁ Open".
4. Update the feature map entry for the board titlebar, if there is one, to describe the new position (no ticket number, per the feature map convention).

No new components, no store changes, no IPC.

## Acceptance criteria
- "← Projects" appears left of the project title and right of the traffic lights, with no overlap at the 80px padding.
- Clicking it goes to the projects list (`/`).
- A long project title still ellipsizes, and "← Projects", Open In and ⌁ Open keep their full width.
- The empty titlebar gap still drags the window, and so does the title.
- The right cluster no longer contains "← Projects".
- The Open In popover still opens to the right (`.titlebar-lead .filter-popover`) and isn't clipped.
- Looks right in the light and dark themes and in a narrow (~800px) window.

## Verification
Before merging, launch the app against an isolated DB copy (see the run-app-before-merge / CDP recipe). Then check: the button's position and click, dragging the window from the gap and from the title, a long title ellipsizing, the ~800px width, and both themes.

## Out of scope
- Renaming or restyling the button.
- A keyboard shortcut for back navigation.

## Open questions
None.

## Branch / worktree
Branch `t240-the-projects-button`, worktree `.worktrees/t240`.
