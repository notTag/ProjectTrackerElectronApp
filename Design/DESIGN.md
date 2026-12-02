# Project Tracker — DESIGN.md

Stitch project: ProjectTracker — id `11619235795664756494`

A record of the Project Tracker desktop app (Electron + Vue 3) as it looks today. Every value below is read from the source (`src/styles/*.css`, `src/uiDemo.ts`, `src/modalWidth.ts`, `@nick_tag_tech/themes`). Screen names and numbering follow `feature-map.md`. Screenshots live in `Design/screenshots/`; `Design/README.md` maps each one to its feature-map section and Stitch screen.

## 1. Overview

- **Product**: a local-first macOS app that scans folders for git projects (Dashboard) and gives each project a kanban board of tickets run by coding agents (Board).
- **Personality**: quiet, dense, utilitarian. A developer tool: flat surfaces, thin borders, one accent color, no illustrations, no gradients, small type, emoji/Unicode glyphs as icons (▤ ⌁ ⚙ ▶ ⇣ ✕ ↻ ⑂ ⌂ ☑).
- **Platform**: desktop only. Window opens at 1280×840, minimum 960×680. Native title bar hidden; each view draws a 48px themed title strip with macOS traffic lights at (12, 17).
- **Theming**: 17 themes (2 light, 15 dark) from `@nick_tag_tech/themes`. `useThemeEffect()` writes `--color-*` vars and `data-theme-type` on `<html>`. Default theme: **Solarized Light**. All UI reads theme tokens; only status colors are fixed.
- **Look knobs**: radii and surface opacity are per-machine `--ui-*` CSS variables (Settings → UI Settings) with CSS fallbacks equal to the defaults below.

## 2. Colors

### 2.1 Theme tokens

| Token | CSS var | Role |
|---|---|---|
| surface | `--color-surface` | page background, ticket card fill |
| surfaceRaised | `--color-surface-raised` | panels, cards, lanes, modals, inputs, secondary buttons |
| surfaceOverlay | `--color-surface-overlay` | popover menus, settings content pane |
| text | `--color-text` | body text |
| textMuted | `--color-text-muted` | labels, counts, meta, placeholders |
| textOnAccent | `--color-text-on-accent` | text on accent fills |
| accent | `--color-accent` | primary buttons, selected tile/option, focus/hover borders, drop indicators |
| accentCyan | `--color-accent-cyan` | assignee text, metric bars, notice toast tint |
| accentYellow | `--color-accent-yellow` | reserved accent |
| destructive | `--color-destructive` | error toast, red hints, error text |
| link | `--color-link` | links |
| linkHover | `--color-link-hover` | link hover |
| border | `--color-border` | 1px borders everywhere |
| headerBg | `--color-header-bg` | title strip |
| selection | `--color-selection` | text selection |
| hover | `--color-hover` | row/button hover fill |

### 2.2 Default theme — Solarized Light (`solarized-light`, light)

| Token | Value |
|---|---|
| surface | `#FDF6E3` |
| surfaceRaised | `#EEE8D5` |
| surfaceOverlay | `#DDD6C1` |
| text | `#657B83` |
| textMuted | `#93A1A1` |
| textOnAccent | `#FFFFFF` |
| accent | `#AC9D57` |
| accentCyan | `#2AA198` |
| accentYellow | `#B58900` |
| destructive | `#DC322F` |
| link | `#268BD2` |
| linkHover | `#1A6DA0` |
| border | `#DDD6C1` |
| headerBg | `#EEE8D5` |
| selection | `#268BD230` |
| hover | `#D3CBB880` |

### 2.3 Other themes

| Theme | id | Type | surface | surface-raised | text | accent |
|---|---|---|---|---|---|---|
| SynthWave '84 | `synthwave-84` | dark | #262335 | #241b2f | #ffffff | #ff7edb |
| Dark Modern | `dark-modern` | dark | #1F1F1F | #181818 | #CCCCCC | #0078D4 |
| Dark+ | `dark-plus` | dark | #1E1E1E | #252526 | #D4D4D4 | #0078D4 |
| Monokai Dimmed | `monokai-dimmed` | dark | #1e1e1e | #272727 | #c5c8c6 | #3655b5 |
| Red | `red` | dark | #390000 | #330000 | #F8F8F8 | #ff6666 |
| Solarized Dark | `solarized-dark` | dark | #002B36 | #00212B | #839496 | #2AA198 |
| Dark High Contrast | `hc-dark` | dark | #000000 | #0a0a0a | #FFFFFF | #FFA500 |
| Solarized Light | `solarized-light` | light | #FDF6E3 | #EEE8D5 | #657B83 | #AC9D57 |
| Light High Contrast | `hc-light` | light | #FFFFFF | #F5F5F5 | #292929 | #0F4A85 |
| Noctis | `noctis` | dark | #052529 | #041d20 | #b2cacd | #009999 |
| Gruvbox Theme | `gruvbox` | dark | #282828 | #1d2021 | #ebdbb2 | #d79921 |
| Bear Theme | `bear` | dark | #1f2023 | #191a1d | #bcb28d | #e6844f |
| Lunar Pink Theme | `lunar-pink` | dark | #131313 | #0f0f0f | #dddddd | #a7097a |
| Theme + | `theme-plus` | dark | #282c34 | #21252b | #abb2bf | #61afef |
| Claude Code | `claude-code` | dark | #201a17 | #171311 | #f2e7dc | #d97745 |
| Codex | `codex` | dark | #101827 | #0b1220 | #e4ecff | #4cc9f0 |
| Hermes | `hermes` | dark | #0b0f0d | #101612 | #d8e7df | #10a37f |

### 2.4 Fixed (theme-independent) colors

| Use | Value | Source |
|---|---|---|
| Agent running dot / ✓ done / ready badge | `#22C55E` | `--agent-status-green`, `.ready-badge` (`board.css`) |
| Agent failed | `#EF4444` | `--agent-status-red` |
| Agent blocked / interrupted | `#F59E0B` | `--agent-status-amber` |
| PR state open | `#2DA44E` | `:is(.pull-request-pill, .pull-request-dot)` (`ticket-modal.css`) |
| PR state draft | `#8C959F` | same |
| PR state merged | `#8250DF` | same |
| PR state closed / none | `#6E7781` | same |
| `.danger` (known bug: reads undefined `--color-danger`, so it never follows the theme; use `destructive`) | `#C0392B` | `ticket-modal.css` |
| Modal backdrop | `rgba(0,0,0,0.42)` | `modal.css` |
| Error toast fill | `color-mix(destructive 14%, surface)` | `toasts.css` |
| Notice toast fill | `color-mix(accentCyan 18%, surface)` | `toasts.css` |

## 3. Typography

- **UI font**: `Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`; root 16px, line-height 1.45.
- **Mono font**: `ui-monospace, SFMono-Regular, monospace` (paths, branches, versions, command previews, orchestrator prompt).
- **Scale in use** (rem of 16px):

| Size | Where |
|---|---|
| 2.5rem | image dropzone "+" |
| 1.7rem | metric tile number |
| 1.4rem | card metric tile number |
| 1.3rem | icon buttons (▤ ⌁) |
| 1.15–1.18rem | ticket modal title input, project card name |
| 1.05–1.1rem | Auto Run question line, poll stepper − / + |
| 1rem | Swimlane Store and scan-issues headings |
| 0.95rem | title strip title, lane name |
| 0.9rem | ticket card title, popover rows, theme names |
| 0.85–0.86rem | form labels, checklist rows, metric tile label |
| 0.8–0.83rem | lane count, previews, tables, find-bar count |
| 0.75–0.78rem | meta lines, eyebrows, command preview |
| 0.68–0.72rem | label chips, theme group headings, unseen badge |

- **Weights**: 400 body, 500 ticket number, 600 table headers / ticket title input, 700 titles, eyebrows, selected values, badges.
- **Eyebrow**: 0.78rem, 700, uppercase, `textMuted` (e.g. "FIRST LAUNCH", "DETAILS", "AUTO RUN · IN DEVELOPMENT").

## 4. Spacing and layout

- Base rhythm: 4px steps; common gaps 4, 6, 8, 10, 12, 14, 16px. Page padding 16–24px.
- **Title strip**: 48px tall, padding `0 12px 0 80px` (clears traffic lights), sticky, z-index 100, buttons 28px tall, min-width 58px, padding `0 12px`; under 1180px tighter padding.
- **Dashboard**: 8 metric tiles in one row (`repeat(8, 1fr)`), tile padding 16px; toolbar row; project grid `repeat(auto-fill, minmax(min(100%, 460px), 1fr))`, gap 14px; card padding 16px.
- **Board**: shell `height: calc(100vh - 48px)`, padding `16px 0 20px`, gap 12px. Lanes in a horizontal scroll row, gap 12px. Lane default width 260px (resizable 200–900px), padding 12px, inner gap 8px. Ticket card padding 10px.
- **Modals**: backdrop padding 24px. Default width `min(560px, 100%)`, padding 24px. Ticket modals 760px. Expand → 85vw. Edge-drag resize up to window − 48px; widths saved per machine.
- **Settings panel**: floating, 688×520 default (min 688×280), sidebar + scrolling content pane.
- **Graph view**: node 180px wide; side panel 280px .. window − 320px.
- **Z-order**: title strip 100 · modal backdrop 200 · settings panel 250 · toasts 300 · find bar 1000.

## 5. Shape and elevation

| Surface | Radius | Knob |
|---|---|---|
| Swim lane | 8px | `--ui-radius-lane` (0–24) |
| Ticket card | 6px | `--ui-radius-card` (0–24) |
| Modal | 8px | `--ui-radius-modal` (0–24) |
| Button | 8px | `--ui-radius-button` (0–24) |
| Inputs, tiles, project cards, popovers | 8px | fixed |
| Popover rows, image thumbs, code blocks | 6px | fixed |
| Find bar | 10px | fixed |
| Graph node | 12px | fixed |
| Pills, label chips, swatches | 999px | fixed |

- Opacity knobs `--ui-alpha-modal|lane|card` (0–100, default 100) fade only the fill via `color-mix(... transparent)`.
- Card text justify `--ui-card-text-align` (left) and content align `--ui-card-align-items` (start).
- Shadows: modal `0 24px 80px rgba(0,0,0,.25)`; popover `0 16px 36px rgba(0,0,0,.18)`; settings panel `0 12px 40px rgba(0,0,0,.25)`; expanded project card `0 14px 36px rgba(0,0,0,.12)`; dragged lane `0 8px 24px rgb(0 0 0/.25)`; toast `0 2px 8px rgba(0,0,0,.3)`; find bar `0 4px 18px #0002`.

## 6. Components

- **Button (primary)**: min-height 40px, padding `0 16px`, radius 8, `accent` fill, `textOnAccent` text, no border. Disabled: opacity .55.
- **Button (secondary)**: `surfaceRaised` fill, `text` color; in the title strip a 1px `border`. Hover: `hover` fill + inset 1px `accent` ring.
- **Icon button**: 40×40, 1.3rem glyph (▤ ⌁ ⚙ ▶ ✕ ↻ ×).
- **Input / select / textarea**: 1px `border`, radius 8, padding `8px 10px`, `surfaceRaised` fill; selects use a CSS chevron.
- **Labeled dropdown trigger**: "Label: **Value**" (Open In: Warp, Theme: Solarized Light, Workflow: Development Workflow, All Statuses: Any).
- **Popover menu**: `surfaceOverlay`, 1px border, radius 8, padding 6, min-width 190; rows radius 6, padding `6px 8px`, hover fill; selected row = `accent` fill + ✓. Theme popover groups LIGHT / DARK with 14px swatches.
- **Metric tile**: raised card, label `textMuted` 0.86rem over a 1.7rem number; selected = `accent` fill, `textOnAccent` text.
- **Project card**: raised card, name, mono path in `accentCyan`, chips row (source, status, priority, pm, git, package.json, readme), GitHub row; expanded adds tabs Details / README / Metrics.
- **Tag / label chip**: pill, 1px border, `textMuted`, 0.7rem, padding `1px 6px`.
- **Swim lane**: raised column, 1px border, radius 8; heading = name (0.95rem, ellipsis) + count + ▶ Auto Run + ⚙; No status lane is dashed and transparent. Hover border `accent`.
- **Ticket card**: `surface` fill, 1px border, radius 6, padding 10; checkbox + "#N **Title**", optional description preview, assignee (cyan), label chips, ☑ done/total, ⑂ branch, ⌂ worktree, vN.N.N, PR #N ↗ with state dot, agent run badge, **auto** and green **ready → Lane** badges.
- **Modal shell**: eyebrow header, title, fields, footer actions right-aligned (Cancel secondary-text, primary action). Ticket/lane modals add header icon buttons (closed-eye fields menu, Expand, Clone) and collapsible `<details>` sections with rotating chevron.
- **Toasts**: fixed top-right under title strip (top 56, right 16), max 360px, radius 8, padding `10px 12px`; error (red tint) stays until ×, notice (cyan tint) auto-closes after 30s; 300ms fade.
- **Settings panel**: floating, draggable, sidebar of icon+label rows (selected = accent bar), headings BOARD SETTINGS / UI SETTINGS; content pane `surfaceOverlay`; UI Settings rows = slider + number box.
- **Find bar**: floating raised pill-ish bar, input 220px, "N of M", ↑ ↓ ×.
- **View switch**: two 40×32 icon buttons in a bordered 9px-radius track with an `accent` slider.
- **Stepper pill**: `−` · value · `+` (orchestrator poll; `∞` at the floor).
- **Info tip ⓘ**: hover/focus bubble in the top layer, anchored to the icon.
- **Graph node**: 180px, radius 12, 1px `textMuted` border, "Swim lane · N" caption; selected = accent ring; terminal lanes double border; edges with dots at both sides.

## 7. Screen inventory

| § | Screen / view | Purpose and key elements | Screenshot(s) |
|---|---|---|---|
| 1.1 | Window + title strip | 48px themed strip, traffic lights, right-aligned action cluster | all |
| 1.2 | Application menu | Native macOS menu (not rendered by the app) | — not capturable |
| 1.4 | Find on page | ⌘F floating bar, live "N of M", ↑ ↓ × | `1.4-find-on-page.png` |
| 1.5 | Theme picker | Popover grouped LIGHT / DARK, swatches, ✓ | `1.5-theme-picker.png` |
| 1.6 | Open In picker | Warp, Terminal, Ghostty, iTerm2, Cursor, Zed, VSCode | `1.6-open-in-picker.png` |
| 1.7 | Notices and errors | Top-right overlay toast | `1.7-notices-toasts.png` |
| 2.0 | Dashboard | Title strip, 8 metric tiles, toolbar, project grid | `2.0-dashboard-full.png` |
| 2.1 | 📊 Metrics popover | Per-project closed / PRs table with totals | `2.1-metrics-popover.png` |
| 2.2 | Scan directories panel | Dirs list with × per path | `2.2-scan-directories-panel.png` |
| 2.4 | Metric tiles | Eight filter tiles, selected = accent | `2.0-dashboard-full.png`, `1.7-notices-toasts.png` |
| 2.5 | Toolbar | Search, status/priority multi-select, sort, Asc/Desc, Clear | `2.5-toolbar-filter-sort.png` |
| 2.6 | Project card (collapsed) | Name, path, chips, GitHub row, ▤ ⌁ | `2.0-dashboard-full.png` |
| 2.6 | Expanded card: Details | Status, priority, notes, third-party, hidden | `2.6a-card-details.png` |
| 2.6 | Expanded card: README | Rendered README | `2.6b-card-readme.png` |
| 2.6 | Expanded card: Metrics | Bar charts + tiles | `2.6c-card-metrics.png` |
| 2.6 | Empty state | "No projects match the current view." | `2.6d-empty-state.png` |
| 2.7 | Scan issues panel | Lists failed scan paths | — needs a failing scan dir; see README |
| 2.8 | First-launch modal | Path input, Browse, Skip, Scan Folder | `2.8-first-launch-modal.png` |
| 3.0 | Board | Title strip, filter bar, lanes, cards (full width) | `3.0-board-full.png` |
| 3.1 | Workflow picker | Board's workflows + Create new Workflow | `3.1-workflow-picker.png` |
| 3.3 | Filter bar | Workflow label, filter box, lane filter, Assigned to me, column toggles, X of Y, Clear, view switch | `3.3-filter-bar.png` |
| 3.3 | Swim lane filter menu | Multi-select of lanes | `3.3b-filter-bar-swim-lane-menu.png` |
| 3.3 | Workflows modal + Swimlane Store | Workflow list, create tile, store section | `3.3c-workflows-modal.png` |
| 3.4 | Lane column + ticket card | Card close-up with all optional fields | `3.4-ticket-card.png`, `3.0-board-full.png` |
| 3.5 | Settings panel: Display | Ticket Dashboard, Swimlane, Ticket Card, Swim lane settings fields | `3.5a-settings-panel-display.png` |
| 3.5 | Settings panel: Metrics | Board metrics table inline | `3.5b-settings-panel-metrics.png` |
| 3.5 | Settings panel: UI Settings | Radius/opacity sliders, align selects, Reset | `3.5c-settings-panel-ui-settings.png` |
| 3.6 | New ticket modal | Title, Status, Next Lane, Description template, Images | `3.6-new-ticket-modal.png` |
| 3.7 | New swim lane modal | Name, Cancel / Add lane | `3.7-new-swim-lane-modal.png` |
| 3.8 | Ticket modal (all sections) | Header meta, title, Details, Git, Links & Images, Checklist, Agent completion, footer | `3.8a-ticket-modal-full.png` |
| 3.8 | Ticket modal: Details | Status, Assignee, Description, Labels, Version | `3.8b-ticket-modal-details.png` |
| 3.8 | Ticket modal: Git | Branch, Worktree, Merge Request pill, PR override | `3.8c-ticket-modal-git.png` |
| 3.8 | Ticket modal: Links & Images | External links, image dropzone | `3.8d-ticket-modal-links-images.png` |
| 3.8 | Ticket modal: Checklist | done/total, items, add input | `3.8e-ticket-modal-checklist.png` |
| 3.8 | Ticket modal: Agent completion | Who runs it, When it's done, Run preview + buttons | `3.8f-ticket-modal-agent-completion.png` |
| 3.8 | Ticket fields menu | Closed-eye popover of field checkboxes | `3.8g-ticket-modal-fields-menu.png` |
| 3.8 | Delete ticket confirm | "Are you sure you want to delete ticket #N?" | `3.8h-ticket-modal-delete-confirm.png` |
| 3.9 | Lane settings modal | Name; Agent, Orchestrator, Auto Run sections; Delete lane, Save to Store, Done | `3.9-lane-settings-modal.png` |
| 3.10 | GitHub issue import | ⇣ Pull issues button (disabled without a GitHub repo); no dialog of its own | `3.0-board-full.png` (button) |
| 3.11 | Auto Run dialog | Inline agent/model question, Orchestrator section (Agent, Model, Machine), terminal, Ticket agents run on, Cancel / Run | `3.11-auto-run.png` |
| 3.12 | Graph view | Lane nodes, entry arrow, details sidebar | `3.12a-graph-view.png` |
| 3.12 | Graph view: lane selected | Sidebar with lane details + prompt rules | `3.12b-graph-view-lane-selected.png` |
| — | Dark theme swatch | Board in Solarized Dark | `theme-solarized-dark.png` |
