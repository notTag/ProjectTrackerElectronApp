# PRD — #250 Native hover tooltips match the ⓘ InfoTip bubble

## PRD needed?
Yes. The change is small in code, but it reaches every `title` in the renderer (116 `title=` / `:title=` attributes across 26 `.vue` files) and has edge cases around timing, disabled buttons, dynamic text, accessibility, and suppressing the OS tooltip. Development needs them written down.

## Design needed?
No. The look already exists: the ⓘ `InfoTip` bubble (`.info-tip-bubble`, `src/styles/ticket-modal.css:237`). This ticket reuses it. There are no new visual decisions, so the ticket skips the Design lane.

## What
One app-wide tooltip that replaces the OS-drawn `title` tooltip in the renderer. Hovering or keyboard-focusing any element that has a `title` shows the same themed bubble that ⓘ uses: same surface, border, radius, shadow, padding, font size, max width, `pre-line` wrapping, and the same placement. Call sites don't change. Every current and future `title` gets it automatically.

## Who
Everyone using the board. It matters most on disabled buttons, where the tooltip is the only explanation of why an action is blocked (agents-running lists, workflow publish/delete reasons, "An agent is running on this ticket."). Today that text appears in a grey OS box, after the OS delay, ignoring the app theme. In dark mode it looks like it belongs to a different app.

## Problem
The app has two hover-help styles:
- **ⓘ InfoTip**: themed, placed below and left-aligned, flips to stay on screen, dismissable with Escape, shows on keyboard focus.
- **Native `title`**: drawn by the OS, unthemed, never shown on keyboard focus, can't be dismissed, and its placement follows the cursor.

The inconsistency looks unfinished. The native box also gives keyboard users nothing.

## How it should work

### Architecture
- Add one component, `src/components/TitleTooltip.vue`, mounted once in `src/App.vue` next to `PageFind`. It renders one bubble element (`<span role="tooltip" popover="manual" class="tooltip-bubble">`) and owns all the listeners.
- Use delegated listeners on `document`: `pointerover` / `pointerout` for hover and `focusin` / `focusout` for focus, plus `pointerdown`, `keydown` (Escape, capture phase like InfoTip), `scroll` (capture) and window `blur`.
- Find the target with `event.target.closest('[title]')`. The innermost titled element wins, as it does for native tooltips.
- Anchor the bubble with CSS anchor positioning, the same way InfoTip does. While the bubble shows, set `style.anchorName = '--title-tip'` on the target and `position-anchor: --title-tip` on the bubble. Clear the target's `anchorName` on hide.
- Don't add a tooltip library. Native popover plus anchor positioning already covers the placement, and Electron 35 (Chromium 134) supports both.

### Suppressing the native tooltip (no double tooltip)
- When the hover/focus timer starts, move the target's `title` into `data-title-tip` and remove `title`. Removing it right away, before the delay ends, stops the OS timer from winning the race.
- On hide, put `title` back from `data-title-tip` and remove the data attribute. The DOM looks exactly as it did before, so Vue patching, tests and `[title]` selectors stay correct.
- **Dynamic `:title`**: Vue patches the `title` attribute when the bound value changes, which can happen while the tooltip is showing. A `MutationObserver` (`attributeFilter: ['title']`) on the active target picks up the new value, updates the bubble text and `data-title-tip`, and removes `title` again. If the new value is empty or whitespace, hide the tooltip.
- Read the bubble text when the tooltip shows, not when the pointer arrives, so a value that changed during the delay is current.

### Timing
- Show after **400 ms** of continuous hover or focus on the same target. Moving to another titled element restarts the timer.
- Hide **immediately** on pointer leave (`pointerout` to an element outside the target), `pointerdown` anywhere, Escape, window blur, or `focusout` when the tooltip was opened by focus.
- If the target leaves the DOM or loses its `title` while showing, hide and clean up. Check `isConnected` in the observer callback and on hide.
- Scrolling: `position-visibility: anchors-visible` (already on the bubble) hides it when the anchor scrolls out of view. No JS is needed for that.

### Escape (same as InfoTip)
- Escape hides the tooltip. Call `stopPropagation()` only when the tooltip was opened by keyboard focus, so Escape still closes a modal on the first press when the tooltip came from hovering.
- After Escape the tooltip stays dismissed until the pointer leaves the target or focus moves. It doesn't come back while the pointer rests there.
- Both InfoTip and TitleTooltip listen on `window` keydown in the capture phase. They never show at the same time, because the ⓘ button has no `title`.

### Keyboard
- `focusin` on a target that matches `:focus-visible` starts the same 400 ms timer. Don't show on focus from a mouse click, which is not `:focus-visible`. That matches InfoTip.

### Disabled buttons (required)
- Electron 35 / Chromium 134 should dispatch `pointerover`/`pointerout` on disabled form controls (Chromium changed this around M116) [~70% confidence: confirm in the real app first]. **Verify this first**, by hovering a disabled Publish button in the Workflows modal.
- If those events don't fire: track `pointermove` on `document` (throttled with `requestAnimationFrame`) and find the target with `document.elementsFromPoint(x, y)`, then `.closest('[title]')`. Use the same code path for every element, not a special case for disabled ones.
- Disabled buttons can't take focus, so they have no keyboard tooltip. That is a known limit and matches native. Leave it.

### Accessibility
- The bubble has `role="tooltip"` and a stable `id` (`useId()`).
- While the bubble shows, the `title` is removed, so add the bubble's id to the target's `aria-describedby` (append to any existing ids). On hide, restore the original `aria-describedby` exactly, or remove it if there wasn't one.
- While hidden, the element keeps its normal `title`, so screen readers announce it as before.

### Empty titles
- A `title` that is empty or only whitespace shows nothing. Leave the attribute alone and don't start the timer.

### Shared styles
- Move `.info-tip-bubble` out of `ticket-modal.css` into a shared global stylesheet (for example `src/styles/base.css`) and rename it **`.tooltip-bubble`**. Both `InfoTip.vue` and `TitleTooltip.vue` use that class. Don't duplicate the rule. Keep `top: calc(anchor(bottom) + 4px)`, `left: anchor(left)`, `position-try-fallbacks`, `position-visibility`, `max-width: min(280px, 70vw)`, `white-space: pre-line`, and the theme tokens (`--color-surface-raised`, `--color-border`, `--color-text`). Light and dark mode then match automatically.
- Add `pointer-events: none` to the bubble, so a bubble sitting over the pointer can't trigger `pointerout` on the target and flicker.

### Known non-coverage (out of scope)
- The window title strip (`src/styles/base.css:70`, `-webkit-app-region: drag`) gets no pointer events. Titles there don't show with either approach.
- Native tooltips outside the renderer DOM: macOS menu bar, tray, window buttons, OS file dialogs.
- Changing any tooltip wording, and rich/HTML content.

## Acceptance criteria
- Hovering any titled element in the renderer shows a bubble identical to the ⓘ bubble (surface, border, radius, shadow, padding, font size, max width, `pre-line`), in light and dark themes.
- Placement: below the element, left-aligned, flips to stay on screen, hides when the element scrolls out of view.
- The OS tooltip never appears alongside it. While the bubble shows, the target has no `title` attribute. On hide, the original `title` is back.
- Works for every existing `title` with no call-site edits, and for titles added later. A `:title` that changes while the tooltip shows updates the bubble text.
- Shows on disabled buttons (for example Workflows modal Publish/Delete while an agent runs, and the TicketCard agent-running button).
- Shows after about 400 ms. Hides immediately on pointer leave, mousedown, Escape and window blur.
- Keyboard `:focus-visible` on a titled element shows it. Escape behaves like InfoTip.
- A screen reader gets the text as the element's description both while the bubble shows (`aria-describedby` → bubble) and while it's hidden (`title`).
- An empty or whitespace `title` shows nothing.
- InfoTip behaves exactly as before and shares the `.tooltip-bubble` rule. No duplicated bubble CSS.
- `feature-map.md` describes the tooltip behaviour (one row or note in the general UI section, rebuild-spec style, no ticket numbers).

## Tests
- `src/components/TitleTooltip.test.ts` (happy-dom, vitest fake timers):
  - hover → no bubble before 400 ms, bubble after, with the title text. `title` is moved to `data-title-tip`, and `aria-describedby` includes the bubble id.
  - pointer leave → `title` and `aria-describedby` restored exactly, bubble hidden.
  - empty or whitespace title → nothing happens.
  - changing `title` while shown → bubble text updates and `title` is removed again.
  - Escape → hides, and stays hidden until the pointer leaves.
  - target removed from the DOM while shown → hides without throwing.
- Update `InfoTip.test.ts` if it checks the class name.
- Run the real app on an isolated DB copy (see the drive-app-via-CDP memory) to check disabled-button hover, that no native tooltip appears, dark mode, and flipping at the window edge. Put a screenshot of a disabled-button tooltip next to an ⓘ tooltip in the PR.

## Open questions
None.

## Worktree
- Branch `t250-the-native-hover`
- `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t250`
