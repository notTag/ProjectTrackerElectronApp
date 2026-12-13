# PRD — #251 Settings button on the project dashboard

Branch `t251-on-the-project` · Worktree `.worktrees/t251` · Base `main @ 11f8ed6` (v0.12.0)

## Is a PRD needed? Is design needed?
- PRD: yes, a short one. The button itself is trivial, but the shared Settings panel has to behave differently with no board (hide Board Settings, choose a fallback section without changing the board's selection). Those rules need to be written down.
- Design: no. It reuses the existing `⚙ Settings` button (`class="secondary"`) and the existing floating panel. Nothing new to look at. → goes to In Development.

## What we're building
A `⚙ Settings` button in the top right of the project dashboard titlebar. It opens the same floating Settings panel the board uses, showing only the app-wide groups: **UI Settings** and **App Settings → Machine**.

## Who it's for
Project Tracker users on the dashboard (project list) who want to change app-wide settings: UI sliders, or Machine settings such as the machine name and agent CLI paths.

## Problem it solves
UI Settings and Machine settings apply to the whole app, but today the only way in is the board titlebar. To change them, the user has to open some project board first. The dashboard, where the user starts, has no way in.

## How it works

### Verified current state (main @ 11f8ed6)
- `src/uiDemo.ts:127`: `uiDemoPanelOpen = ref(false)`. `:130`: `selectedSettingsSection = ref<SettingsSection>('display')`. Both are module state.
- `src/components/UiSettingsPanel.vue:22`: `SECTION_GROUPS` = board (display, metrics, autoRun) / ui (ui) / app (machine). The board sections are filled by slots `#display` `#metrics` `#autoRun` from BoardView.
- `src/views/DashboardView.vue:416`: `.titlebar-actions` holds OfflineBadge, MetricsPanel, OpenInPicker, ThemePicker, Add, Dirs, scan progress, Cancel, Scan. No Settings button.
- `src/views/DashboardView.vue:215`: `handleEscapeKey` handles directoryPendingRemoval and expandedProjectPath only.
- `src/views/BoardView.vue:333`: the board's Esc closes `uiDemoPanelOpen`. Copy this.

### Behavior
1. **Button (D1).** `<button class="secondary" title="Settings" @click="uiDemoPanelOpen = !uiDemoPanelOpen">⚙ Settings</button>` goes last in the dashboard's `.titlebar-actions`, after Scan, so it's the rightmost control. Same label and style as the board's button.
2. **Panel (D2).** DashboardView renders `<UiSettingsPanel v-if="uiDemoPanelOpen" />` with no slots.
3. **Hide Board Settings with no board (D3).** In UiSettingsPanel, filter `SECTION_GROUPS` to drop the `board` group unless `$slots.display || $slots.metrics || $slots.autoRun`. That needs `useSlots()` in `<script setup>`. No new prop.
4. **Section fallback (D4).** Add an `activeSection` computed. If the board group is hidden and `selectedSettingsSection` is a board section, use `'ui'`. Otherwise use `selectedSettingsSection`. Use `activeSection` for the `selected` class, `aria-current` and the content `v-if` chain. Clicking a section still writes `selectedSettingsSection`. Never write the fallback into the shared ref, so the board's last selection survives a dashboard visit.
5. **Esc (D5).** Add a `uiDemoPanelOpen` branch to the dashboard's `handleEscapeKey`: close the panel and `preventDefault`. It goes first, since the panel floats on top of everything else.
6. **Open state carries over (D6).** `uiDemoPanelOpen` is module state. A panel left open on a board stays open after ← Projects and shows the dashboard version. Accepted, no extra code.

### Files
- `src/views/DashboardView.vue`: import `UiSettingsPanel` and `uiDemoPanelOpen`, add the button, render the panel, add the Esc branch.
- `src/components/UiSettingsPanel.vue`: filtered groups computed, `activeSection` computed.
- `feature-map.md`: update the Dashboard titlebar entry and the Settings panel entry. Note that the dashboard shows only UI Settings and App Settings.

## Acceptance criteria
- The dashboard titlebar shows `⚙ Settings` as its rightmost control, styled like the board's.
- Clicking it opens the floating Settings panel. Clicking it again, clicking ✕, or pressing Esc closes the panel.
- On the dashboard the sidebar shows only UI Settings and App Settings (Machine). There is no Board Settings heading, and a UI Settings section is selected on open.
- UI Settings sliders and Machine settings work from the dashboard and persist exactly as they do from a board.
- The board's Settings panel is unchanged: all three groups, and the last board selection (e.g. Metrics) is still selected after visiting the dashboard.
- `bun run test`, typecheck and lint pass.
- Run-app check on an isolated DB copy via CDP: open the panel from the dashboard, close it with Esc, open a board, confirm the board panel is intact.

## Tests
- A UiSettingsPanel unit test: mounted with no slots, it renders no Board Settings group and shows the `ui` section even when `selectedSettingsSection === 'display'`, and the ref stays `'display'`. Mounted with slots, it shows all three groups.

## Out of scope
- Moving ThemePicker, OpenInPicker, Add, Dirs or Metrics from the dashboard titlebar into the panel.
- Board Settings (Display, Metrics, Auto-Run) on the dashboard.
- New settings sections.

## Open questions
None.
