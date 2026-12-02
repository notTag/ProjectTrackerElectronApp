# PRD #200 — Auto Run modal shows two dropdowns labeled "Machine"

## Goal

The Auto Run confirm modal keeps both machine pickers, but each one says what it places: ticket agents vs. the orchestrator. Nobody reads the ticket picker as a duplicate of the orchestrator's.

## Verified (2026-12-02, branch `t200-bug-there-are` @ 944be24)

- `src/components/board/AutoRunConfirmModal.vue:138-141` — `<label>Machine <MachineSelect v-model="orchestratorMachine" /></label>` inside `<section v-if="!isHeadless" class="auto-run-orchestrator">` under the "Orchestrator" eyebrow, next to Agent + Model
- `src/components/board/AutoRunConfirmModal.vue:154-159` — `<p class="auto-run-question"><label>Machine <MachineSelect v-model="laneMachine" /></label></p>` after the Shell sentence, no heading
- Modal reads as sentences: "Run N separate [agent] agents with [model] for N tickets?" … "Each opens in its own [shell] tab." … then the bare "Machine [select]"
- `MachineSelect` (`src/components/machines/MachineSelect.vue`) is a plain `<select>` with no label of its own; accessible name comes from the wrapping `<label>`
- Both selects' accessible names are "Machine" today
- Two pickers are intended (#162 ticket machine, #165 orchestrator machine) — this is a labeling bug, not a duplicate control
- No component test mounts `AutoRunConfirmModal` (no spec found), so no test queries the "Machine" label

## Change

One line in `AutoRunConfirmModal.vue:156`: label text `Machine` → `Ticket agents run on`.

```vue
<p class="auto-run-question">
  <label>
    Ticket agents run on
    <MachineSelect v-model="laneMachine" />
  </label>
</p>
```

- Fits the modal's sentence style ("Each opens in its own [shell] tab." / "Ticket agents run on [machine]")
- Orchestrator picker unchanged: it already sits under the "Orchestrator" eyebrow beside Agent + Model, and its name ("Machine") no longer collides
- Position unchanged: the overrides list and `placementHint` below it already describe ticket placement, so they stay attached

## Out of scope

- Renaming the orchestrator label to "Orchestrator machine" — parity only, the eyebrow already scopes it. Do it if review wants it
- Merging to one picker (orchestrator follows ticket machine) — reverses #162/#165, needs a new decision
- Any change to emitted picks, overrides, placement hint, Headless behavior

## Acceptance criteria

- Modal never shows two controls labeled "Machine"
- Ticket-agent picker reads "Ticket agents run on [machine]"
- Orchestrator picker stays in the Orchestrator section, hidden when Shell = Headless
- Accessible names differ: "Ticket agents run on" vs "Machine"
- `confirm()` still emits `machine: laneMachine` and `orchestratorMachine` unchanged
- `bun run test` + typecheck pass

## Design

Not needed — a label-text change using existing styles and layout.

## Verify

- Run app on isolated DB copy, open Auto Run on a lane with tickets
- Terminal shell: see Orchestrator › Machine and "Ticket agents run on" — distinct
- Headless: Orchestrator section hidden, "Ticket agents run on" still shown
- PR screenshot of the modal in both modes
