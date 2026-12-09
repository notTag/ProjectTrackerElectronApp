# PRD #225 — Store one app-wide default orchestrator prompt in the DB

| Field | Value |
| --- | --- |
| Ticket | #225 |
| Status | Idea → **PRD** (no open questions) |
| Branch | `t225-store-one-app` |
| Worktree | `.worktrees/t225` |
| Base | `main` @ a0ec581 |

Note: this PRD was written on a machine without the tracker DB or the orchestrator, so the ticket row was not updated and no message was sent. Copy the status, branch and worktree above into the ticket.

## Goal

One default orchestrator prompt for the whole app, stored once in the DB and visible there. A lane runs its own prompt if it has one, otherwise the app default. The template in code is only used to seed and upgrade that row, never at launch.

## Verified (2026-12-08, `main` @ a0ec581)

- Resolution today: `orchestratorPrompt()` (`src/shared/orchestrator.ts:444`) uses `currentAgentOrchestratorPrompt`, then `defaultAgentOrchestratorPrompt`, then `renderOrchestratorPrompt(lane, parts, context)`. The modal preview uses `defaultOrchestratorPrompt()` (`:421`) the same way
- The template is not lane-neutral. `orchestratorPromptTemplate()` (`:411`) still bakes in, per lane and machine:
  1. `context.projectPath` in the first line and in the ticket SQL (`watchedTicketsWhere(context.projectPath, lane.id)`)
  2. the Ticket state section, which is the local `sqlite3 -readonly …` query or the remote "Ticket state: …" line (`orchestratorIsRemote(context.placement)`)
  3. `laneInstructionsSection(lane)`, the old per-lane extras (`swim_lanes.orchestrator_prompt`)

  Everything else is already tokens (`ORCHESTRATOR_PROMPT_TOKENS`, `:242`). For remote placements `filledSavedPrompt()` (`:430`) appends `{{machine}}` when a saved prompt lacks it
- Lane Settings (`src/components/board/LaneSettingsModal.vue:258-268, 455-485`): **Save as default** writes the lane's `defaultAgentOrchestratorPrompt` and clears current; **Reset to default** clears current; **Restore app default** applies `APP_ORCHESTRATOR_PROMPT_PATCH` (clears both)
- Column: `swim_lanes.default_agent_orchestrator_prompt` (`electron/storage/schema.ts:66`, `ADDED_COLUMNS :286`), mapped in `rowMappers.ts:117`, written in the lane upsert (`stateRepository.ts:1674-1705`), allowed in `electron/ipcValidators.ts:71, 88`, typed in `src/shared/tickets.ts:29`
- Lane copies also live as JSON: `workflows.lanes_json`, `lane_store.lane_json`, `lane_store_versions.lane_json`. Store-linked lanes keep `synced_fingerprint` from `laneFingerprint()` (`stateRepository.ts:220`)
- Settings: `user_settings (user_id, key, value)`, read with `readSetting`, written from state (`stateRepository.ts:141`, theme at `:473`). FK to `users`, so a seed must run after `ensureUser()`
- Migrations: run in the `StateRepository` constructor transaction, gated by `schema_meta` version (`SCHEMA_VERSION = 8`). A DB snapshot is taken before migrations (`snapshotIfStale`)
- Repo convention so far: "migrations are additive only" (dormant columns at `schema.ts:62, 78`). This ticket deliberately breaks it (see Decisions)

## Requirements

### R1 — A lane-neutral template with three new tokens

`src/shared/orchestrator.ts`:

- Add to `ORCHESTRATOR_PROMPT_TOKENS` and `ORCHESTRATOR_TOKEN_MEANINGS` (not required tokens):
  - `{{project_path}}`: the board's project path
  - `{{ticket_state}}`: the whole Ticket state section (local read-only query with `{{database_path}}` already filled, or the remote line)
  - `{{lane_instructions}}`: the Lane instructions section, empty when the lane has none
- `orchestratorPromptParts()` fills them from the same code that builds them today, so the rendered text for a lane is byte-identical to today's template
- When a token fills to empty, collapse the blank lines it leaves (no run of more than one blank line, no trailing blank lines)

### R2 — Frozen template versions

New `src/shared/orchestratorDefaultPrompts.ts`:

- `ORCHESTRATOR_DEFAULT_PROMPT_VERSIONS: readonly string[]` — each entry is a literal string (not built from code), oldest first. V1 = today's template with the three R1 tokens in place of the baked-in parts
- `CURRENT_ORCHESTRATOR_DEFAULT_PROMPT` = the last entry
- A unit test asserts that `CURRENT_ORCHESTRATOR_DEFAULT_PROMPT` filled for a sample lane equals what the R1 renderer produces, so the code and the frozen text cannot drift
- Changing the template from now on = append a new version (and the test forces that)
- Delete `renderOrchestratorPrompt` / `orchestratorPromptTemplate` / `defaultOrchestratorPrompt` / `APP_ORCHESTRATOR_PROMPT_PATCH` once nothing uses them. Launch never builds the template from code

### R3 — Storage of the app default

- `schema.ts`: `SETTING_DEFAULT_AGENT_ORCHESTRATOR_PROMPT = 'default_agent_orchestrator_prompt'`
- `ProjectTrackerState` gets `defaultAgentOrchestratorPrompt: string`, read via `readSetting` and written via the state→settings map, like `themeId`
- The repository guarantees a non-blank value: missing or blank row → `CURRENT_ORCHESTRATOR_DEFAULT_PROMPT` (seeded, R4)
- Web server path uses the same repository, so it gets the field with no extra work. Check the web bridge passes it through

### R4 — Migrations (schema version 9)

In the constructor transaction, after `ensureUser()`, each gated by `storedSchemaVersion() < 9` unless noted:

1. **Seed** — `INSERT OR IGNORE INTO user_settings (user_id, key, value)` the current template for the repository's user
2. **Fold lane defaults into current** — for each `swim_lanes` row with non-blank `default_agent_orchestrator_prompt`:
   - current non-blank → leave current (it is what runs today)
   - current blank and default equals (trimmed) V1 filled with that lane's `{{project_path}}`, `{{ticket_state}}` (local) and `{{lane_instructions}}` → leave current blank (the lane was running the template; it now follows the app default)
   - otherwise → `current_agent_orchestrator_prompt = default_agent_orchestrator_prompt`
3. **Drop the column** — `ALTER TABLE swim_lanes DROP COLUMN default_agent_orchestrator_prompt`. Remove it from `SCHEMA_SQL` and `ADDED_COLUMNS`, the row mapper, the upsert, the IPC validator and the `SwimLane` type
4. **Fingerprints** — recompute `synced_fingerprint` for store-linked lanes in the same step, so dropping the field does not mark them as changed since sync. Lane JSON in store entries must fingerprint the same way (ignore the old key)
5. **Template upgrade** (every start, not version-gated) — if the stored app default equals an older entry of `ORCHESTRATOR_DEFAULT_PROMPT_VERSIONS` exactly, set it to the current one. Any other text (user-edited) is left alone

JSON copies (`workflows.lanes_json`, `lane_store.lane_json`, `lane_store_versions.lane_json`) are not rewritten. The lane JSON reader applies the rule from step 2 when it meets the old `default_agent_orchestrator_prompt` / `defaultAgentOrchestratorPrompt` key, then drops the key. That keeps store history and sync state unchanged and still loses nothing on swap or import.

### R5 — Launch and preview

- `orchestratorPrompt()` takes the app default from `OrchestratorPromptContext` (new field `appDefaultPrompt`, filled from state) and runs `nonBlank(lane.currentAgentOrchestratorPrompt) || context.appDefaultPrompt` through `filledSavedPrompt()` (the old `{{database_path}}` normalisation and remote `{{machine}}` append still apply)
- Blank counts as unset (the column is `NOT NULL DEFAULT ''`, so this is `COALESCE(NULLIF(TRIM(current), ''), <default>)` in TS)
- Modal preview uses the same function input, so preview and launch cannot drift

### R6 — Lane Settings

- Above the Orchestrator prompt box, one status line: **Uses the app default** or **This lane's own prompt**
- Leaving the box with text equal (trimmed) to the app default, or blank → clears the lane's current prompt (lane follows the app default). Other text → saved as the lane's own prompt (unchanged behaviour)
- **Save as app default** (renamed from Save as default), shown while the box text is non-blank and differs from the app default: writes the `user_settings` row and clears this lane's own prompt. Tooltip: "Every lane without its own prompt uses this, in every project"
- **Restore app default**, shown while the lane has its own prompt: clears the lane's current prompt. No confirm
- **Reset to default** is removed: with one default it does the same as Restore app default
- Update the Orchestrator prompt ⓘ tip text (`LaneSettingsModal.vue:68`) to match
- Old per-lane extras: still shown through `{{lane_instructions}}`; first edit folds them into the lane's own prompt, as today

### R7 — Tests

`electron/storage/stateRepository.test.ts`:
- Seeding: new DB → setting equals `CURRENT_ORCHESTRATOR_DEFAULT_PROMPT`; existing setting is not overwritten
- Column-drop migration on a v8 DB with: a lane whose default is custom and current blank (→ current = old default); a lane whose default equals its rendered template (→ current stays blank); a lane with both set (→ current unchanged). Column is gone afterwards; store-linked lane is not marked changed
- Template upgrade: stored = older version → upgraded; stored = edited text → untouched
- Lane JSON with the old key folds on read (workflow swap / store import)

`src/shared/orchestrator.test.ts`:
- Fallback: blank / whitespace current → app default; non-blank current → current
- Launch never calls the code template (app default from context only)
- R2 drift test
- New tokens fill; empty `{{lane_instructions}}` leaves no extra blank lines

Component test (`LaneSettingsModal`): status line both ways; Save as app default writes the setting and clears current; Restore app default clears current; Reset to default is gone.

Update existing tests that use `defaultAgentOrchestratorPrompt`, `APP_ORCHESTRATOR_PROMPT_PATCH`, `orchestratorPromptTemplate` (`orchestrator.test.ts`, `projectTypes.test.ts:119`, `stateRepository.test.ts`).

### R8 — Docs

`feature-map.md`, Orchestrator section (`:542-552`): resolution is lane's own prompt → app default (`user_settings.default_agent_orchestrator_prompt`); the code template only seeds/upgrades it; new tokens; status line; Save as app default / Restore app default; Reset removed. Also fix PRD-era mentions of `swim_lanes.default_agent_orchestrator_prompt` in `feature-map.md`.

## Acceptance criteria

- [ ] `user_settings` row `default_agent_orchestrator_prompt` exists after first start and equals the current template; no per-lane default column or flag
- [ ] Launch prompt = lane's own prompt if non-blank, else the app default; the code template is never read at launch
- [ ] Save as app default writes the one row; Restore app default empties the lane's own prompt
- [ ] `swim_lanes.default_agent_orchestrator_prompt` is gone; a custom saved default became the lane's own prompt
- [ ] Template upgrade rewrites only an untouched older default
- [ ] Lane Settings shows "Uses the app default" / "This lane's own prompt"
- [ ] R7 tests pass; `bun run test` green; `feature-map.md` updated

## Decisions

- **Drop the column, as the ticket says**, though the repo has kept old columns dormant so far. Risk: an older build opening the same DB file after the migration would fail on lane saves (its upsert names the column). Accepted: the snapshot before migrations allows a manual rollback
- **Template made lane-neutral with three new tokens** (R1). Without this one stored text cannot serve every lane and project
- **Frozen literal versions** (R2) so "matches the previous template exactly" has something exact to compare to. Upgrade matches any older version, not only the last one, so a DB that skipped a release still upgrades
- **App default is per `user_settings.user_id`**, as the ticket names that table. Desktop has one local user, so it is app-wide in practice
- **Lane with both current and a saved default**: current is kept; the never-running default text is not carried over (it stays in the pre-migration snapshot)
- **JSON copies fold on read** instead of a rewrite, so store history and sync fingerprints don't change
- **Reset to default removed**, Save as default renamed to **Save as app default**, because its scope is now every lane

## Out of scope

- Per-board defaults
- Ticket agent (non-orchestrator) lane prompts
- Rewriting existing lanes' own prompts to use the new tokens

## Open questions

None
