# PRD #195 — Google Stitch project init

## Goal

Seed Google Stitch with an accurate record of the app as it is today, so tickets in the "Design - Google Stitch" lane start from one shared master project (`ProjectTracker`) instead of from scratch. Record only. No redesign.

## Deliverables

| Path | What |
|---|---|
| `Design/DESIGN.md` | Design system + screen inventory, Stitch project id |
| `Design/screenshots/*.png` | Full-height captures, named `<section>-<view>.png` |
| `Design/README.md` | Index: screenshot → feature-map section → Stitch screen id |
| Stitch project `ProjectTracker` | DESIGN.md as design system, one screen per screenshot |
| PR on `t195-google-sitch-project` | All of the above |

## Requirements

### R1 — `Design/DESIGN.md`

Format follows the DESIGN.md shape Stitch expects (UTF-8, file named exactly `DESIGN.md`): overview, colors, typography, spacing/layout, shape (radii), components, then app-specific screen inventory.

Source of every value: the code, never a guess.

- **Colors**: themes come from `@nick_tag_tech/themes` (`node_modules/@nick_tag_tech/themes/`, ships `dist/`, with CSS in `dist/css/`). `useThemeEffect()` writes `--color-*` vars + `data-theme-type` on `<html>`. List the token names, then the default theme's values in full; other themes as a compact table (name, type, bg/surface/text/accent) only.
- Fixed non-theme colors: pull from `src/styles/*.css` (e.g. success green on `.agent-status`, PR pill states `open/draft/merged/closed` in `:is(.pull-request-pill, .pull-request-dot)`).
- **Typography**: font stacks + the size scale actually used (base.css uses 0.68rem → 1.7rem; collect from all of `src/styles/`).
- **Shape / surfaces**: `src/uiDemo.ts` `UI_DEMO_CONTROLS` defaults — lane radius 8, card 6, modal 8, button 8; opacity knobs (`--ui-alpha-*`). Note these are per-machine look knobs over CSS fallbacks.
- **Spacing / layout**: gaps, paddings, lane widths, modal widths (`src/modalWidth.ts`) from the CSS.
- **Components**: buttons, inputs, pills/labels, ticket card, lane column, modal shell (`modal.css`), toasts (`toasts.css`), panels (`panels.css`), popovers (theme picker, Open In).
- **Screen inventory**: one entry per feature-map section 1–3 heading that has UI (see R2 list), each with purpose, key elements, and its screenshot filename.
- Header block: `Stitch project: ProjectTracker — id <id>` (filled after R4).

### R2 — Screenshots

Capture list (feature-map numbering; sub-views get a suffix):

| File | Section |
|---|---|
| `1.4-find-on-page.png` | Find on page (⌘F) |
| `1.5-theme-picker.png` | Theme picker popover |
| `1.6-open-in-picker.png` | Open In picker |
| `1.7-notices-toasts.png` | Toast/notice (if reproducible without faking errors; else skip + note) |
| `2.0-dashboard-full.png` | Dashboard, full height |
| `2.2-scan-directories-panel.png` | Dirs panel |
| `2.5-toolbar-filter-sort.png` | Toolbar w/ filter/sort open |
| `2.6a-card-details.png` / `2.6b-card-readme.png` / `2.6c-card-metrics.png` | Expanded card tabs |
| `2.6d-empty-state.png` | Project list empty state |
| `2.7-scan-issues-panel.png` | Scan issues panel (if demo data can trigger it) |
| `2.8-first-launch-modal.png` | First-launch modal |
| `3.0-board-full.png` | Board, full width + height |
| `3.3-filter-bar.png` | Filter bar active |
| `3.4-ticket-card.png` | Card close-up (labels, PR pill, agent status) |
| `3.5-settings-panel.png` | ⚙ Settings / Display |
| `3.6-new-ticket-modal.png` | New ticket |
| `3.7-new-swim-lane-modal.png` | New swim lane |
| `3.8a…3.8n-ticket-modal-<section>.png` | Ticket modal, one per accordion section, plus full-height scroll |
| `3.9-lane-settings-modal.png` | Lane settings (scroll full) |
| `3.10-github-import.png` | Pull issues modal (no network: capture loading/empty/error state; never real issues) |
| `3.11-auto-run.png` | Auto Run dialog |
| `3.12-graph-view.png` | Graph view |
| `theme-<name>.png` | Optional: one board shot per extra theme, only if cheap |

Planned list. The shipped files, split views (`3.5a–c`, `3.8a–h`, `3.12a–b`) and skipped ones (`2.7`, `3.10`) are recorded in `Design/README.md`, which is authoritative.

Rules:
- **Privacy**: fresh, empty `PROJECT_TRACKER_USER_DATA=<scratch>/userdata` — do NOT `.backup` the real DB (the usual CDP recipe copies it; here that would leak real ticket text). Fresh userdata also gives the first-launch modal for free.
- Demo data: throwaway repos under `/tmp/pt-demo/Code/` (`git init`, package.json, README, a few commits), added via dashboard Scan. Board tickets/lanes/labels created through the UI or `window.projectTracker` IPC so they persist; generic text only ("Add login form", "Fix flaky test").
- Launch: `bun install` (worktree has no `node_modules`), `bun run build`, `env -u VITE_DEV_SERVER_URL PROJECT_TRACKER_USER_DATA=… ./node_modules/.bin/electron . --remote-debugging-port=<free port>`. Before any capture, assert `location.href` contains `.worktrees/t195`.
- Capture via CDP `Page.captureScreenshot` with `captureBeyondViewport: true` + clip to `document.scrollingElement` size; for modals/panels whose content scrolls internally, either temporarily lift the scroll container's `max-height`/`overflow` via `Runtime.evaluate` for the shot, or stitch multiple viewport shots. Fixed window size (e.g. 1440×900, DPR 2) for all shots.
- Default theme for all main shots.
- Capture script lives in the scratchpad, not the repo (one-off tool).

### R3 — `Design/README.md`

Table: file → feature-map section → one-line description → Stitch screen id. Plus how the shots were made (isolated DB, demo data, window size, theme).

### R4 — Stitch project

1. `list_projects` → confirm no `ProjectTracker` exists (reuse if it does, don't duplicate).
2. `create_project(title: "ProjectTracker")` → record id in DESIGN.md, README, and the ticket.
3. `upload_design_md` (base64 of DESIGN.md) → `create_design_system_from_design_md` with the screen instance the upload returns (`get_project` if needed), `deviceType: DESKTOP`.
4. Screens: Stitch MCP has no "create empty screen" or "upload image". Per screenshot: `generate_screen_from_text` with a minimal placeholder prompt that names the screen after its file (e.g. `"Placeholder screen titled 3.8a-ticket-modal-overview"`), cheapest model (`GEMINI_3_5_FLASH_LITE`), `DESKTOP`; then `update_screen` with `screenshotBase64` + `updateMask: ["screenshot"]`. Generation can take minutes: don't retry on timeout, poll `get_screen`.
5. Verify with `list_screens`: count = PNG count, each title matches a file. Where Stitch's generated title ≠ filename and no rename call exists, the README mapping (screen id ↔ file) is the source of truth — note it there.
6. Re-upload DESIGN.md after the project id is written into it (step 2 edit), so Stitch holds the final version.

### R5 — PR

Commit `Design/` + this PRD on `t195-google-sitch-project`; PR body in TOF-GH. Stage by path (tests drop temp dirs at repo root).

## Acceptance checks

- `Design/DESIGN.md`, `Design/README.md`, `Design/screenshots/` exist; every screenshot in README and vice versa.
- Every UI heading in feature-map §1–3 maps to ≥1 screenshot or an explicit "not capturable: why" line in README.
- No real project names, paths or ticket text visible in any PNG (spot-check every image before upload).
- Stitch: project titled exactly `ProjectTracker`; design system present; `list_screens` count = PNG count; every screen shows the uploaded screenshot.
- Project id present in DESIGN.md, README and ticket description.

## Risks

- **Screen count / time**: ~35 placeholder generations, minutes each. Run sequentially, log ids as you go so a crash resumes instead of duplicating.
- **Placeholder HTML**: generated screens carry Stitch HTML that doesn't match the screenshot. Acceptable (out of scope to fix); note in README that only the screenshot is authoritative.
- **Internal-scroll modals**: the lift-the-max-height trick can reflow layout; check each shot visually.
- **GitHub import / toasts / scan issues**: may need states only real data produces; skip with a note rather than fake errors in code.

## Out of scope

Redesign; generating designs/variants beyond placeholders; Stitch code export; updating `SwimlaneAgentPrompt/Design/AgentPrompt.md` (follow-up); full theme matrix.
