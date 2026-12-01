# PRD #194 — Lane prompt Text / Rules toggle

Branch `t194-toggle-between-free` · worktree `.worktrees/t194`

## Problem
- Lane settings modal edits Agent + Orchestrator prompts only as free textareas
- Rules-list editor (#79, reorder #170) exists only in the Graph sidebar
- Want: pick Text or Rules per prompt section in the lane modal, same stored prompt either way

## Acceptance criteria
- AC1: Agent section + Orchestrator section each get a 2-button segmented toggle **Text** / **Rules** in the prompt label row (`aria-pressed` on each button)
- AC2: Text view = today's textarea, unchanged (ids, `@input`/`@change`, placeholder)
- AC3: Rules view = Graph sidebar behaviour: edit rule (Enter commits, Shift+Enter newline), × delete, "+ Add rule", ☰ drag + ArrowUp/ArrowDown reorder (focus follows moved handle), "No rules yet" when empty
- AC4: Same stored prompt. Rules view reads `lanePromptDraft[kind]` → orchestrator shows the default template when no current prompt is set
- AC5: Switching view calls `commitTypedPrompts()` first → typed-but-uncommitted text saved, Rules shows it
- AC6: Rules saves go through `lanePromptPatch(kind, text)` + set `lanePromptDraft[kind] = text` → orchestrator result equal to default (trimmed) still clears `currentAgentOrchestratorPrompt`
- AC7: Missing-token warning (body + collapsed summary) + Save as default / Reset to default / Restore app default work in both views (they read `lanePromptDraft` / lane fields, so AC6 keeps them correct)
- AC8: View choice per section (`agent` / `orchestrator`), shared across lanes, survives modal close/reopen + lane switch, resets on app restart, default Text
- AC9: Field hidden (`showsLaneField('agentPrompt' | 'orchestratorPrompt')` false) → no toggle
- AC10: Rules view shows hint "Editing here rewrites the prompt as a bullet list" when `rulesToPrompt(promptRules(text)) !== text.trim()` (prose / headings would be flattened on first rule save)
- AC11: Graph sidebar behaviour unchanged

## Design

### 1. `src/components/PromptRulesEditor.vue` (new, extracted from `TicketGraph.vue` ~L268–330 script, ~L427–466 template)
- Props: `prompt: string`, `label: string` (e.g. "Agent prompt" — used in aria-labels `"<label> rule N"`, `"New <label> rule"`)
- Emits: `save(text: string)` = `rulesToPrompt(rules.map(trim).filter(Boolean))`
- Owns: `adding`, `draggingIndex`, `dropTargetIndex`, `handleToFocus`, `vFocus`, `vFocusWhen`, `commitOnEnter`, `dropIndicatorClass`, keyboard move
- One editor = one prompt → `RuleSlot {field, index}` collapses to plain `index`; drop the `field` checks (cross-section drag impossible by construction)
- Row key `${index}:${rule}` unchanged (re-mount after save resets textarea + refocuses handle)
- Keep class names `graph-rule`, `graph-rule-handle`, `graph-rule-delete`, `graph-rule-add` — styles global in `src/styles/ticket-modal.css:605`, so modal gets them free. No rename
- Root `<section class="graph-rules" :aria-label="label">`; heading + "Additional context" hint stay in parent (Graph only)

### 2. `TicketGraph.vue`
- `v-for section in promptSections` → heading, agent-file hint, `<PromptRulesEditor :prompt="selectedLane[section.field] ?? ''" :label="section.title" @save="emit('editLane', selectedLane, { [section.field]: $event })" />`
- Delete moved state/fns. Zero behaviour change

### 3. `src/modalWidth.ts`
- `export const lanePromptView = reactive<Record<'agent' | 'orchestrator', 'text' | 'rules'>>({ agent: 'text', orchestrator: 'text' })`
- Reuse `LaneMarkdownKind` type if importable without a cycle, else inline union
- Same ponytail note as neighbours: app-session only

### 4. `LaneSettingsModal.vue`
- Toggle sits inside `.label-with-tip` row, after InfoTip. Buttons `type="button"`, class `secondary`, `aria-pressed`
- Buttons inside the current wrapping `<label>` would forward clicks to the textarea → change that wrapper to a `<div>` (same classes); textarea keeps `id` + `aria-labelledby` so its accessible name is unchanged. Check for `label` element selectors in modal CSS and give the `<div>` the same layout
- `setPromptView(kind, view)`: `commitTypedPrompts(); lanePromptView[kind] = view`
- `v-if="lanePromptView[kind] === 'text'"` textarea, `v-else` `PromptRulesEditor :prompt="lanePromptDraft[kind]" :label="..."` `@save="saveRulesPrompt(lane, kind, $event)"`
- `saveRulesPrompt(lane, kind, text)`: `delete uncommittedPrompts[kind]; lanePromptDraft.value[kind] = text; editLane(lane, lanePromptPatch(kind, text))`
- AC10 hint: computed per kind, `field-hint` class, under the editor

### 5. `feature-map.md`
- Lane settings modal section: Text/Rules toggle, session-only, shared per section
- Graph section (~L581): rules editor = shared `PromptRulesEditor`

## Tests
Repo has no DOM test env (vitest + `vue/server-renderer` SSR only, no `@vue/test-utils` / jsdom). Don't add one for this ticket.
- Pure logic → unit tests in `src/shared/moveRules.test.ts`: if save/edit/delete/add helpers get pulled out of the component (e.g. `rulesPromptAfter(rules)` trim+filter+join), test there
- AC10 condition: unit test the "would rewrite" predicate (prose prompt → true, bullet-only prompt → false)
- SSR render tests (pattern: `src/components/SwimlaneStoreSection.test.ts`):
	- `PromptRulesEditor`: renders one row per rule, "No rules yet" for empty prompt
	- `LaneSettingsModal`: `lanePromptView.agent = 'rules'` → no `#lane-agent-prompt` textarea, rules rows present; orchestrator still textarea; hidden field → no toggle
- `src/modalWidth.test.ts`: `lanePromptView` defaults to text/text
- Interaction (edit/add/delete/drag/arrow keys, commit-before-switch, orchestrator default clearing, choice survives lane switch) → drive the real app over CDP on an isolated DB copy before merge
- `bun run test` + typecheck green; Graph sidebar re-checked in the running app

## Risks
- Lossy for prose: first Rules save rewrites prompt as `- rule` lines; default orchestrator template has `##` headings → flattened. Mitigated by AC10 hint only; Text view + Reset to default undo it
- Pre-existing, not fixed: Graph sidebar edits `lane.orchestratorPrompt`, modal uses `currentAgentOrchestratorPrompt` (fallback default) → Graph Orchestrator rules can disagree with modal. Separate ticket

## Out of scope
- Toggle in Graph sidebar (stays rules-only)
- Ticket-level Move rules box (`moveRules`)
- Graph `orchestratorPrompt` vs `currentAgentOrchestratorPrompt` mismatch
- Persisting toggle across restarts
