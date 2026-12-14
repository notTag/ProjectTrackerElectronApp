# Project Tracker — DESIGN.md

Stitch project: ProjectTracker — id `11619235795664756494`

Governing visual, interaction, accessibility and motion design specification for Project Tracker (Electron + Vue 3, with a local web build). Project-specific defaults originate from the supplied implementation record (`src/styles/*.css`, `src/uiDemo.ts`, `src/modalWidth.ts`, `@nick_tag_tech/themes`); they have not been reverified against code. See `feature-map.md` for functional behavior and `Design/README.md` for screenshot and Stitch mappings.

## 0. Governing design specification

This document governs new design work and design reviews. Sections 1–6 establish project-specific visual standards and defaults; proposed token and layout changes describe intended design, not completed implementation. Existing behavior is not proof of design quality.

### 0.1 Authority and precedence

Apply the following order when requirements conflict:

1. Accessibility and functional correctness.
2. Explicit user intent and task requirements (within the above constraints).
3. Usability and interaction design.
4. Responsiveness and perceived performance.
5. Spatial continuity and purposeful motion.
6. Project-specific visual identity.
7. Design tokens and component conventions.
8. Historical implementation and screenshots.
9. Decorative enhancements.

Preserve the quiet, dense, utilitarian desktop identity. The rules below govern how that identity behaves, not a mandate to redesign the application. Apply rules contextually; do not add motion merely to satisfy a rule. Preserve user-configurable appearance settings and native macOS window/menu behavior. Do not undertake unrelated refactors or visual changes without authorization; report existing violations outside the task scope.

### Documentation ownership

| Source | Responsibility |
|---|---|
| `AGENTS.md` | Agent operating instructions and development conventions |
| `DESIGN.md` | Governing visual, interaction, accessibility and motion standards |
| `feature-map.md` | Application capabilities, functional behavior, business logic and implementation references |
| `Design/README.md` | Screenshot inventory and design reference mappings |
| `Design/screenshots/` | Visual references, not binding requirements |
| `@nick_tag_tech/themes` | Authoritative theme definitions and palette values |
| Source code | Actual implemented behavior |
| Engineering backlog | Known defects, approved improvements and unresolved discrepancies |

Consult relevant feature-map sections before modifying a component. DESIGN.md governs intended design quality; the feature map documents functional intent and source code establishes actual behavior. Report discrepancies; do not silently change business logic or functionality to satisfy design guidance. Update the owning document when its subject changes. Do not duplicate feature inventories, theme palettes or screenshot mappings here. Paths are repository-relative; use the actual repository location of DESIGN.md.

### 0.2 Animation and microinteractions

| ID | Principle | Governing instruction |
|---|---|---|
| ANIM-01 | Scale buttons to 0.97 | On pointer press, optionally scale the visual child to 0.97; restore on release or cancellation. Preserve hitbox, focus and layout. Skip for native controls or frequent interactions where distracting. |
| ANIM-02 | Do not animate from scale 0 | Start near final size (e.g. 0.95), optionally with opacity. Avoid collapsing interactive elements to zero. |
| ANIM-03 | Do not animate the next tooltip | Animate the initial tooltip; when moving between adjacent triggers, show subsequent tooltips without replaying entrance motion. |
| ANIM-04 | Origin-aware popovers | Set transform origin from the actual trigger and resolved placement, including collision-driven flips. |
| ANIM-05 | Keep animations fast | Use short durations; never delay available interaction or navigation just to finish an animation. |
| ANIM-06 | Do not animate key presses | Typing, keyboard shortcuts, repeated navigation and keyboard activation must respond immediately; preserve visible focus and state feedback. |
| ANIM-07 | Do not animate frequent UI | Suppress repetitive nonessential motion for filtering, typing, rapid checklist changes, polling and other high-frequency updates. |
| ANIM-08 | Hover parent, move child | Attach hover detection to a stable parent; animate its visual child without moving the hitbox. |
| ANIM-09 | Enlarge small tap areas | Expand small pointer targets using available space without overlapping adjacent controls. For touch-capable web surfaces, prefer 44 × 44 CSS px targets. Do not impose touch sizing on native desktop chrome. |
| ANIM-10 | Ease-out to enter and exit | Default to responsive ease-out entry/exit; use a different exit curve when justified by the interaction. |
| ANIM-11 | Ease-in-out for moving UI | Use ease-in-out for positional transitions requiring smooth acceleration and deceleration. |
| ANIM-12 | No hover on touchscreens | Gate hover-only effects to hover-capable input; provide click/tap and keyboard equivalents. Desktop-first; local web compatibility does not require a mobile-first redesign. |
| ANIM-13 | Experiment with custom easing | Use reusable curves when standard easing is unsuitable; keep similar interactions consistent. |
| ANIM-14 | Blur between icons | Optionally use subtle blur and opacity when changing related icon states; never obscure critical status or focus. |
| ANIM-15 | Chain with a stagger | Use a short stagger for related entrances when sequence conveys meaning; cap total delay and avoid large board/list cascades. |
| ANIM-16 | Swap elements in place | Keep related state changes within stable containers; reserve space to avoid unnecessary layout shifts. |
| ANIM-17 | Move along arcs | Use curved paths only when they clarify spatial movement; straight paths remain appropriate for kanban and graph operations. |
| ANIM-18 | Scale and shadow mid-air | During drag or lift, optionally use subtle scaling and theme-compatible elevation; preserve drop geometry. |
| ANIM-19 | Roll numbers, do not swap | Optionally roll meaningful metric changes; use stable/tabular digits and immediate updates for polling, find counts and critical status. |
| ANIM-20 | Fix shaky animations | Eliminate jitter, flicker, conflicting transitions, unstable origins and inconsistent final positions. |

### 0.3 Interaction and perceived performance

| ID | Principle | Governing instruction |
|---|---|---|
| INT-01 | Pulse to confirm | Use brief localized confirmation only after verified success; provide accessible non-motion feedback. Avoid repetitive pulses. |
| INT-02 | Expand the same element | Prefer expanding an existing card or section when revealing related content; retain modal semantics where a modal is warranted. |
| INT-03 | Crossfade icons with blur | Apply ANIM-14 to related state icons with stable geometry and an accurate accessible name. |
| INT-04 | Rubber-band past the edge | Consider restrained elastic resistance for custom bounded gestures only; respect native macOS scrolling and reduced motion. |
| INT-05 | Reveal with masks | Use clipping/masking for purposeful reveals without shifting neighbors or clipping focus and essential content. |
| INT-06 | Stage the focus | Sequence transitions to direct attention; do not animate every element simultaneously or delay keyboard focus. |
| INT-07 | Fitts's Law | Place frequent controls close to their objects and provide generous, non-overlapping pointer targets within the dense desktop layout. |
| INT-08 | Hick's Law | Group related choices, prioritize common actions and progressively disclose advanced configuration without hiding essential controls. |
| INT-09 | Doherty threshold | Aim for visible interaction acknowledgment under 400ms, preferably sooner. Distinguish pending from completed; optimistic updates only when safe and reversible. |

### 0.4 Functional usability

| ID | Principle | Governing instruction |
|---|---|---|
| UX-01 | Stable primary action | Keep primary actions in consistent locations across related screens and modal states. |
| UX-02 | Persistent labels above inputs | Prefer visible labels above form inputs; compact desktop toolbars may use inline labels with accessible names. Never rely on placeholders alone. |
| UX-03 | Actionable errors | Explain failure, relevant cause when known, and a concrete recovery step. Associate field errors with their inputs; retain diagnostic detail where helpful. |
| UX-04 | Preserve scroll position | Restore dashboard and board scroll, including horizontal lane position, when returning where feasible; preserve relevant filters and selection. |
| UX-05 | Show progress | Display steps for multistep flows and accurate pending/progress states for long-running work; use indeterminate progress when completion cannot be measured. |
| UX-06 | Obvious selected states | Distinguish selected, focused, hovered, disabled and unselected states without relying solely on color. |
| UX-07 | Separate destructive actions | Separate destructive controls from constructive actions; confirm consequential irreversible operations and describe their scope. |
| UX-08 | Teach through empty states | Explain why content is absent and provide relevant next actions (scan folder, clear filters, create ticket), without inventing unavailable capabilities. |
| UX-09 | Explain disabled buttons | Communicate missing prerequisites through visible text or a keyboard-accessible explanation. Do not depend on hover over a disabled native button. |
| UX-10 | Readable line length | Constrain prose such as README, ticket descriptions and help text to comfortable widths; do not constrain tables, code or kanban lanes to prose widths. |

### 0.5 Spatial continuity and navigation

| ID | Principle | Governing instruction |
|---|---|---|
| NAV-01 | The card becomes the page | When navigating from a card to related detail, consider shared-element motion preserving recognizable geometry. For ticket modals, preserve context without breaking modal focus, dismissal or overlay behavior. |
| NAV-02 | Back goes back | Reverse the transition when feasible and restore prior scroll, filter, selection and focus state. If the source no longer exists, use a stable fallback. |
| NAV-03 | Menus start at their button | Expand anchored menus from their trigger and collapse toward the same origin where motion is appropriate. |

### 0.6 Cursor intent and floating UI

| ID | Principle | Governing instruction |
|---|---|---|
| MENU-01 | Recognize diagonal cursor intent | Do not immediately switch active submenus when the pointer crosses another item en route to the intended submenu. |
| MENU-02 | Safe triangle | Use a pointer-to-near-edge triangle for simple submenu geometry; recognize its limitations. |
| MENU-03 | Safe polygon | Prefer a placement-aware safe polygon when needed, using pointer position and destination bounds (up to five vertices); support menus on any side. |
| MENU-04 | Dynamic safe regions | Update geometry for pointer movement and actual rendered placement, including resizing and collision changes; avoid a region that indefinitely follows an unintended pointer. |
| MENU-05 | Restore intentional hover | Release protection on departure or bounded timeout; sibling items must remain responsive. Click and keyboard intent override hover heuristics. |
| MENU-06 | Short intent delay | Start with a configurable 50ms intent delay when needed; tune using actual pointer behavior. |
| MENU-07 | Avoid blanket delays | Do not use universal 300–500ms hover delays to replace pointer-intent geometry. |
| MENU-08 | Generalize selectively | Apply intent protection to interactive submenus, hover cards and floating UI with a traversable gap. Do not add it to simple click menus, passive tooltips or native macOS menus without need. |

### 0.7 Motion and interaction tokens

These are approved design defaults, not claims about existing CSS. Use one centralized motion configuration (CSS custom properties or equivalent shared tokens); reuse established equivalents and migrate literal durations during relevant work. Values may be adjusted centrally with documented justification; reduced-motion overrides take precedence. Do not confuse display lifetime, debounce, polling or intent delays with animation duration.

| Token | Default |
|---|---|
| `motion.duration.instant` | 0ms |
| `motion.duration.feedback` | 100ms |
| `motion.duration.fast` | 150ms |
| `motion.duration.normal` | 200ms |
| `motion.duration.navigation` | 300ms |
| `motion.duration.toast` | Alias of `motion.duration.navigation` (300ms, preserves existing fade) |
| `motion.duration.complex` | 400ms; exceptional, not a universal duration |
| `motion.scale.pressed` | 0.97 |
| `motion.scale.enter` | 0.95 |
| `motion.easing.enter` | `cubic-bezier(0.16, 1, 0.3, 1)` |
| `motion.easing.exit` | `ease-out` |
| `motion.easing.movement` | `ease-in-out` |
| `motion.stagger.interval` | 30ms; cap cumulative delay |
| `motion.icon.blur` | 2px; optional |
| `interaction.hoverIntentDelay` | 50ms; contextual |
| `interaction.feedbackTarget` | Under 400ms acknowledgment |
| `interaction.touchTarget` | 44 × 44 CSS px; touch-capable surfaces; not native desktop chrome |
| `typography.readingWidth` | 65ch for prose |

### 0.8 Agent implementation and review workflow

- Inspect relevant Vue components, existing styles, theme package and screenshot references before changing design. Code establishes current implementation; this specification establishes intended design.
- Reuse semantic theme tokens, shared components and user-controlled `--ui-*` settings. Avoid new hard-coded colors. Verify text, controls, status indicators and focus contrast across supported themes; fixed status colors are not exempt.
- Prefer transform and opacity over layout-affecting animation when practical; measure performance rather than assuming compositor acceleration. Keep animations interruptible; cancel obsolete transitions.
- Respect `prefers-reduced-motion`; remove nonessential motion and retain immediate state feedback. Do not make motion the sole channel for critical information.
- Preserve keyboard focus, accessible names, native control behavior and modal focus containment/restoration. Provide alternatives to hover and drag-only actions where applicable.
- Maintain stable hitboxes, layout, and state. Do not claim agent runs, imports, saves or other operations completed until confirmed.
- Identify applicable rule IDs and interaction states; implement only relevant changes; validate at minimum and default window sizes and representative light, dark and high-contrast themes. Report untested cases, rather than claiming compliance.
- For each audit finding report rule ID, component, observed behavior, expected behavior, recommended implementation, severity (critical/high/medium/low), and testable acceptance criteria. Distinguish verified issues from hypotheses.

### Performance constraints (desktop and local web)

- The feature map (§1.1) documents disabled Electron hardware acceleration due to packaged-build rendering issues. Do not assume GPU compositing; do not enable hardware acceleration as a design change. Measure in packaged Electron and the local web build where applicable.
- Prefer small, localized transform/opacity transitions; avoid continuous or large-area blur, animated shadows, expensive masks and simultaneous shared-element transitions unless profiling demonstrates acceptable performance. Preserve all optional motion principles as options, not mandatory effects. Use immediate state changes when motion causes jank.
- Virtualized lanes (§3.4): do not mount offscreen cards just to animate them, replay entrance animations on recycled cards, animate spacer heights indiscriminately, or interfere with measured heights, scroll anchoring, drag geometry or native find behavior. Preserve the existing find and drag exceptions to virtualization. Animate only stable visible elements and cancel on unmount or state change.
- Validate realistic large boards, rapid filtering, drag and repeated updates; preserve responsive input and accurate counts. Acknowledge asynchronous scans, imports and agent runs promptly without implying completion; show actual progress or pending state, retry/interruption/error where relevant. Do not alter operation semantics.

### 0.9 Design acceptance gate

- [ ] Primary actions acknowledge interaction promptly and accurately; disabled actions and errors provide recovery guidance.
- [ ] Pointer targets are stable and non-overlapping; keyboard and focus interactions remain responsive.
- [ ] Motion has a purpose, appropriate easing and duration, no jitter or redundant high-frequency playback, and a reduced-motion alternative.
- [ ] Navigation restores relevant state; anchored overlays preserve spatial context; interactive submenus handle diagonal pointer intent where relevant.
- [ ] Persistent labels, selected states, destructive-action separation, progress and empty-state guidance are appropriate to the workflow.
- [ ] Prose is readable; dense tables, kanban lanes and code retain functional space.
- [ ] Theme tokens, user appearance settings, native macOS behavior, and window sizing constraints remain intact.
- [ ] Packaged Electron and local web behavior are checked where relevant; large virtualized boards retain stable scroll, drag and find behavior; adaptive layouts preserve readable controls.
- [ ] No new accessibility, performance or functional regression is introduced; untested scenarios are reported.

Source: the previously extracted 50 design rules (20 animation, 9 interaction, 10 usability, 3 navigation, 8 menu). The withheld tenth interaction tip is unknown and excluded. Token values and Project Tracker-specific adaptations are recommendations, not verified existing behavior.

---

## 1. Product design identity

- **Product**: local-first developer tool for managing git projects and agent-driven kanban work. See `feature-map.md` for capabilities.
- **Personality**: quiet, dense, utilitarian; flat surfaces, thin borders, one primary accent, no decorative illustrations or gradients, compact readable type. Existing emoji/Unicode glyphs may remain; standardized monochromatic SVG icons are permitted for new or revised components. Use consistent optical size, stroke, alignment and semantic meaning; label icon-only controls accessibly. Do not replace existing icons wholesale outside the task scope.
- **Platform**: desktop-first macOS Electron, with a local browser build (feature map §4.8). Electron opens at 1280×840, minimum 960×680, with a hidden native title bar and a themed 48px title strip; traffic lights at (12, 17). Apply native chrome rules only in Electron; web layouts must not require native chrome or unavailable desktop features. Support keyboard and pointer input, and touch where applicable.
- **Theming**: `@nick_tag_tech/themes` supplies the supported themes. `useThemeEffect()` writes `--color-*` vars and `data-theme-type` on `<html>`. Default: **Solarized Light** (`solarized-light`). Use semantic theme tokens; retain intentional fixed status colors and specified overlay treatments.
- **Appearance controls**: per-machine `--ui-*` radius, opacity and alignment settings retain their defaults and user overrides.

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

### 2.2 Palette authority

Read palette values and supported theme IDs from `@nick_tag_tech/themes`; do not copy palette hex values into component styles or this specification.

### 2.3 Fixed (theme-independent) colors

| Use | Value | Source |
|---|---|---|
| Agent running dot / ✓ done / ready badge | `#22C55E` | `--agent-status-green`, `.ready-badge` (`board.css`) |
| Agent failed | `#EF4444` | `--agent-status-red` |
| Agent blocked / interrupted | `#F59E0B` | `--agent-status-amber` |
| PR state open | `#2DA44E` | `:is(.pull-request-pill, .pull-request-dot)` (`ticket-modal.css`) |
| PR state draft | `#8C959F` | same |
| PR state merged | `#8250DF` | same |
| PR state closed / none | `#6E7781` | same |
| Modal backdrop | `rgba(0,0,0,0.42)` | `modal.css` |
| Error toast fill | `color-mix(destructive 14%, surface)` | `toasts.css` |
| Notice toast fill | `color-mix(accentCyan 18%, surface)` | `toasts.css` |

Use `--color-destructive` for destructive controls and error messaging. Verify fixed colors and semantic tokens against representative light, dark and high-contrast themes; provide non-color status cues.

## 3. Typography

- **UI font**: `Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`; root 16px, line-height 1.45.
- **Mono font**: `ui-monospace, SFMono-Regular, monospace` (paths, branches, versions, command previews, orchestrator prompt).
### Semantic typography scale

Approved target scale (CSS px equivalents at the 16px root). Centralize these as `--font-size-*` tokens; use rem values to respect zoom. This is a migration target, not a claim that existing styles already match. Validate density and readability before migrating individual components; avoid one-off fractional sizes.

| Token | Size | Role |
|---|---|---|
| `font-size-xs` | 11px / 0.6875rem | Compact chips, group headings, badges |
| `font-size-sm` | 12px / 0.75rem | Metadata, eyebrows, previews, counts, command text |
| `font-size-md` | 14px / 0.875rem | Form labels, checklist rows, tables, ticket titles, popover rows, metric labels |
| `font-size-base` | 16px / 1rem | Body, section headings, title strip, lane headings, stepper text |
| `font-size-lg` | 18px / 1.125rem | Project names, ticket modal titles, prominent question text |
| `font-size-xl` | 22px / 1.375rem | Card metric values |
| `font-size-2xl` | 28px / 1.75rem | Dashboard metric values |
| `font-size-display` | 40px / 2.5rem | Attachment dropzone plus glyph |

- **Icon size**: retain the existing 1.3rem optical size (separate icon sizing, not a text token). Keep icon-only control hitboxes independent of glyph size.
- **Weights**: 400 body, 500 ticket number, 600 table headers / ticket title input, 700 titles, eyebrows, selected values, badges.
- **Eyebrow**: `font-size-sm`, 700, uppercase, `textMuted`.
- Use tabular numerals for changing metric values where supported; maintain readable prose widths (65ch target), allow code and dense data to use appropriate space. Check text zoom and truncation; do not shrink type to solve layout overflow.

## 4. Spacing and layout

- Base rhythm: 4px steps; common gaps 4, 6, 8, 10, 12, 14, 16px. Page padding 16–24px.
- **Title strip**: 48px tall, padding `0 12px 0 80px` (clears traffic lights), sticky, z-index 100, buttons 28px tall, min-width 58px, padding `0 12px`; under 1180px tighter padding.
- **Dashboard**: Prefer eight metric tiles in one row when labels and values fit; use four columns in two rows at narrower widths when needed. Choose the breakpoint using actual content, zoom and available width rather than an arbitrary window breakpoint; test at 960px and 1280px, preserve order and selection, avoid clipping and unnecessary horizontal scrolling. Tile padding 16px; toolbar row; project grid `repeat(auto-fill, minmax(min(100%, 460px), 1fr))`, gap 14px; card padding 16px.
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
| Popover rows, attachment thumbs, code blocks | 6px | fixed |
| Find bar | 10px | fixed |
| Graph node | 12px | fixed |
| Pills, label chips, swatches | 999px | fixed |

- Opacity knobs `--ui-alpha-modal|lane|card` (0–100, default 100) fade only the fill via `color-mix(... transparent)`.
- Card text justify `--ui-card-text-align` (left) and content align `--ui-card-align-items` (start).
- Shadows: modal `0 24px 80px rgba(0,0,0,.25)`; popover `0 16px 36px rgba(0,0,0,.18)`; settings panel `0 12px 40px rgba(0,0,0,.25)`; expanded project card `0 14px 36px rgba(0,0,0,.12)`; dragged lane `0 8px 24px rgb(0 0 0/.25)`; toast `0 2px 8px rgba(0,0,0,.3)`; find bar `0 4px 18px #0002`.

## 6. Component design patterns

These specifications govern appearance and interaction quality. Consult `feature-map.md` for fields, actions, conditions, persistence and workflow behavior. Typography references use the approved target tokens; migration is scoped to relevant implementation work.

- **Button (primary)**: min-height 40px, padding `0 16px`, radius 8, `accent` fill, `textOnAccent` text, no border. Disabled: opacity .55.
- **Button (secondary)**: `surfaceRaised` fill, `text` color; in the title strip a 1px `border`. Hover: `hover` fill + inset 1px `accent` ring.
- **Icon button**: 40×40, 1.3rem optical icon size; existing glyph or standardized SVG.
- **Input / select / textarea**: 1px `border`, radius 8, padding `8px 10px`, `surfaceRaised` fill; selects use a CSS chevron.
- **Labeled dropdown trigger**: "Label: **Value**"; preserve a stable accessible label.
- **Popover menu**: `surfaceOverlay`, 1px border, radius 8, padding 6, min-width 190; rows radius 6, padding `6px 8px`, hover fill; selected row = `accent` fill + ✓. Theme popover groups LIGHT / DARK with 14px swatches.
- **Metric tile**: raised card, label `textMuted` `font-size-md` over a `font-size-2xl` number; selected = `accent` fill, `textOnAccent` text.
- **Project card**: raised card; prioritize name, show path in monospace `accentCyan`, group secondary metadata in chips and related rows; maintain spatial continuity on expansion and use consistent tab styling.
- **Tag / label chip**: pill, 1px border, `textMuted`, `font-size-xs`, padding `1px 6px`.
- **Swim lane**: raised column, 1px border, radius 8; heading prioritizes name (`font-size-base`, ellipsis) with stable count and action hitboxes; No status lane is dashed and transparent. Hover border `accent`.
- **Ticket card**: `surface` fill, 1px border, radius 6, padding 10; prioritize title and selection; group secondary metadata with muted typography, monospace where appropriate, cyan assignee text and label chips. Distinguish statuses using semantic badges and non-color cues; preserve layout when optional fields are hidden. Maintain drag feedback and detail-opening continuity.
- **Modal shell**: eyebrow header, title, fields, footer actions right-aligned (Cancel secondary-text, primary action). Use consistent header icon actions and collapsible `<details>` sections with a rotating chevron where applicable; maintain keyboard behavior and focus.
- **Toasts**: fixed top-right under title strip (top 56, right 16), max 360px, radius 8, padding `10px 12px`; error red tint, notice cyan tint; use `motion.duration.toast` for fade, respect reduced motion. Dismissal and lifetime follow feature map §1.7; do not obscure content or steal focus.
- **Settings panel**: floating, draggable, sidebar of icon+label rows (selected = accent bar), grouped uppercase headings; content pane `surfaceOverlay`; pair appearance sliders with aligned numeric inputs.
- **Find bar**: floating raised pill-ish bar, input 220px, stable match count and compact navigation/dismiss controls.
- **View switch**: two 40×32 icon buttons in a bordered 9px-radius track with an `accent` slider.
- **Stepper pill**: `−` · value · `+`; keep value width and hitboxes stable.
- **Info tip ⓘ**: hover/focus bubble in the top layer, anchored to the icon.
- **Graph node**: 180px, radius 12, 1px `textMuted` border, "Swim lane · N" caption; selected = accent ring; terminal lanes double border; edges with dots at both sides.

- **Attachments**: full-width dropzone with a prominent `font-size-display` plus glyph and clear instructions; consistent 6px-radius preview surfaces for image thumbnails, video previews and document tiles. Document tiles use readable extension badges and filenames; preserve aspect ratio, avoid layout shifts while loading, provide accessible names and separate remove controls. Use clear loading, unsupported-file and error states. Feature map §3.8 governs supported files and actions.

## 7. References

- `feature-map.md`: functional behavior, platform capabilities and implementation references.
- `Design/README.md`: screenshot inventory, feature-map mappings and Stitch references.
- `Design/screenshots/`: existing visual references.
- `src/styles/*.css`, `src/uiDemo.ts`, `src/modalWidth.ts`, Vue components: implementation verification.
- `@nick_tag_tech/themes`: theme palette authority.
