# Design

Record of the Project Tracker app as it looks today, for the "Design - Google Stitch" lane.

- `DESIGN.md`: design system (tokens read from source) + screen inventory
- `screenshots/`: one PNG per screen, modal and nested view, named `<feature-map section>-<view>.png`
- Stitch project **ProjectTracker**, id `11619235795664756494`: DESIGN.md is its design system; every PNG below is a screen titled after its file

## Screenshots

| File | feature-map § | Shows | Stitch screen id |
|---|---|---|---|
| `1.4-find-on-page.png` | 1.4 | Find on page bar with "1 of 2" matches | `6f805bc90f9c4080a076cffcf6181fc0` |
| `1.5-theme-picker.png` | 1.5 | Theme picker popover, LIGHT / DARK groups | `68c248743a7b41df80722f5b93353f96` |
| `1.6-open-in-picker.png` | 1.6 | Open In picker menu | `413c2739343e4175883619007ce41f65` |
| `1.7-notices-toasts.png` | 1.7, 2.3 | Notice toast "Scan found 3 projects." | `f9bcbcd011c34265960087fba76566a4` |
| `2.0-dashboard-full.png` | 2.0, 2.1, 2.4, 2.6 | Dashboard: title strip, metric tiles, toolbar, collapsed cards | `823f108434d040f08437731011585839` |
| `2.1-metrics-popover.png` | 2.1 | 📊 Metrics popover table | `372b9a33f47946d39ca450ec9befcecd` |
| `2.2-scan-directories-panel.png` | 2.2 | Scan directories panel (Dirs) | `bb1c278c748146bc83867e10d6e26da7` |
| `2.5-toolbar-filter-sort.png` | 2.5 | Toolbar with the All Statuses dropdown open | `bcf64625fe0f42c6bde63f87c57614ec` |
| `2.6a-card-details.png` | 2.6 | Expanded project card, Details tab | `d6a8dd9b8f674ca1a44e4c0223d190e2` |
| `2.6b-card-readme.png` | 2.6 | Expanded project card, README tab | `7033f44c94b34d9c9c46c7f72d2a6008` |
| `2.6c-card-metrics.png` | 2.6 | Expanded project card, Metrics tab | `11873d678480410a87fe9c403387b74b` |
| `2.6d-empty-state.png` | 2.6 | Project list empty state | `3fc593acd71a4c1b93acc8d0082a0093` |
| `2.8-first-launch-modal.png` | 2.8 | First-launch modal | `5ecaf2b8c43d42b9a9da6238fd4a6528` |
| `3.0-board-full.png` | 3.0, 3.1, 3.4, 3.10 | Board, full width: title strip, filter bar, every lane | `770b5601d7674b7e9301a87d3b1a61d9` |
| `3.1-workflow-picker.png` | 3.1 | Workflow picker menu | `f74358634a0c4273a0181a085d075f6c` |
| `3.3-filter-bar.png` | 3.3 | Filter bar with a query ("1 of 9", Clear) | `fef147a689334cf5947d3762f076e4dd` |
| `3.3b-filter-bar-swim-lane-menu.png` | 3.3 | Swim lane multi-select menu | `696c1c23ef0946fe96db7113dec90ccc` |
| `3.3c-workflows-modal.png` | 3.3 | Workflows modal with Swimlane Store | `c155772bb55a48f58b183bbfc288a8b5` |
| `3.4-ticket-card.png` | 3.4 | Ticket card close-up (selected, all optional fields) | `9c902b5464d143a59cdae2dba284c14b` |
| `3.5a-settings-panel-display.png` | 3.5 | Settings panel, Display (full scroll) | `47aa57ca872b4add9b080a2ca1af7a6b` |
| `3.5b-settings-panel-metrics.png` | 3.5 | Settings panel, Metrics | `035f2a626d7f4326a6db665483e99f81` |
| `3.5c-settings-panel-ui-settings.png` | 3.5 | Settings panel, UI Settings knobs | `82f01109ab4f4c15a6b5e14de3b3583a` |
| `3.6-new-ticket-modal.png` | 3.6 | New ticket modal | `4c8ef0b461cd402b94ed098f504469f7` |
| `3.7-new-swim-lane-modal.png` | 3.7 | New swim lane modal | `72a1b536c5cd4eb58fd525c6b930567a` |
| `3.8a-ticket-modal-full.png` | 3.8 | Ticket modal, every section open (full scroll) | `edc0128efbb9446c843177f7d28ce52a` |
| `3.8b-ticket-modal-details.png` | 3.8 | Ticket modal, Details section | `97b0dd95a4da492aad8508057fefe882` |
| `3.8c-ticket-modal-git.png` | 3.8 | Ticket modal, Git section (Merge Request pill) | `27b28e5e6de447c8b0c264dbff31c5bb` |
| `3.8d-ticket-modal-links-images.png` | 3.8 | Ticket modal, Links & Images section | `d4de512e7e2e4a32b304edc0325e87d8` |
| `3.8e-ticket-modal-checklist.png` | 3.8 | Ticket modal, Checklist section | `ac54eacc795541538b6f96dfb5e784f0` |
| `3.8f-ticket-modal-agent-completion.png` | 3.8 | Ticket modal, Agent completion section | `dec4f0d997fe41d2bfad171174e37b75` |
| `3.8g-ticket-modal-fields-menu.png` | 3.8 | Ticket fields (closed-eye) menu | `160b3371a63b40338011c082e3441615` |
| `3.8h-ticket-modal-delete-confirm.png` | 3.8 | Delete ticket confirm | `e1f26a447b8f47638e38a0963cbf8f69` |
| `3.9-lane-settings-modal.png` | 3.9 | Lane settings modal (full scroll) | `984a7296c76d4ad58ec4da5cfe08b187` |
| `3.11-auto-run.png` | 3.11 | Auto Run dialog | `79f7975628574ba599c89463549d1f38` |
| `3.12a-graph-view.png` | 3.12 | Graph view, nothing selected | `f711c3cc4f3a4393bb04dab1841b71b7` |
| `3.12b-graph-view-lane-selected.png` | 3.12 | Graph view, lane selected | `199d65c4dbff4d86b5fda2da0aa6f4ba` |
| `theme-solarized-dark.png` | 1.5 | Board in Solarized Dark (theme swatch) | `ce290f49ed7242e79a457e316e723746` |

Stitch screens are placeholders generated from a one-line prompt, then given the PNG as their screenshot. Only the screenshot is authoritative; the generated HTML behind each screen is not the app.

## Not captured

| § | Why |
|---|---|
| 1.2 Application menu | Native macOS menu, not rendered by the app |
| 1.3, 1.8, 1.9 | Routing, outside-change refresh and auto-update have no UI of their own |
| 2.7 Scan issues panel | Needs a scan directory that fails (permission denied / missing path); adding one goes through the native folder dialog |
| 3.2 Board notices | Same toast component as 1.7 |
| 3.10 GitHub issue import | No dialog: the ⇣ Pull issues button (disabled here, no GitHub repo) imports straight onto the board; shown in `3.0-board-full.png`. Never pointed at a real repo |
| 3.4 "No swim lanes yet" | Would mean deleting every lane on the demo board |

## How the shots were made

- Built app from this branch (`bun run build`), launched with a fresh empty `PROJECT_TRACKER_USER_DATA` dir, never the real database
- Demo data only: three throwaway git repos (`acme-web`, `data-pipeline`, `mobile-app`) under `/tmp/pt-demo/Code`, scanned through the first-launch modal; nine generic tickets created through the New ticket modal
- Driven over the Chrome DevTools Protocol; captured at 1440px wide, device scale 2, height grown to fit the page or the open modal/panel (internal scroll containers lifted for full-height shots); board and graph shots widened to show every lane
- Default theme (Solarized Light) for every shot except `theme-solarized-dark.png`
