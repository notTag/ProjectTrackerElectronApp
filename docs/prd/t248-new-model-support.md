# PRD — #248 Add support for new models that have been released

Branch `t248-add-support-for` · worktree `.worktrees/t248`
PRD required: yes (new main-process detection, new secrets storage, new Settings panel)
Design needed: no (API Keys panel reuses the existing Settings section + field pattern; no new layout)

## What we're building

1. Model dropdowns that pick up newly released models on their own, without a code change or app release.
2. A one-time catch-up of the built-in lists: Astra 6.3, Sol/Astra 6.2, Gemini 4 Neon.
3. A model dropdown for Hermes (today it has none).
4. A Settings → App Settings → **API Keys** panel for the Anthropic and Google keys used to list models.

## Who it's for

Anyone handing tickets to an agent (Auto Run dialog, lane prompts, ticket agent/model fields, #73). Today they either wait for a release or type the id by hand under `Custom…` and hope it's spelled right.

## Problem it solves

- `models` on each built-in in `src/shared/agents.ts` is hard-coded: Claude Code (:45), Codex (:69), opencode (:96). Each model launch = edit + release.
- Already stale: `gpt-6.3-astra`, `gpt-6.2-sol`, `gpt-6.2-astra` are missing from Codex and opencode.
- Hermes has no `modelArgs`, so its model can't be picked at all.
- No way to pick Gemini 4 Neon anywhere.

## How it should work

### Static list bump (D4)
- Codex `models`: prepend `gpt-6.3-astra`, `gpt-6.2-sol`, `gpt-6.2-astra`.
- opencode `models`: add `openai/gpt-6.3-astra`, `openai/gpt-6.2-sol`, `openai/gpt-6.2-astra`, `google/gemini-4-neon`.
- Hermes: `modelArgs: ['-m']`, `providerArgs: ['--provider']`, `models` = `anthropic/claude-opus-5-5`, `anthropic/claude-sonnet-5-5`, `openai-codex/gpt-6.3-astra`, `gemini/gemini-4-neon` (D5 below).
- Claude Code list unchanged (already current).

### Hermes model id (D5, checked 2026-12-13, revised in development)
- Dev check: `hermes -m google/gemini-4-neon -z …` failed (sent through the configured Codex provider); `-m openai/gpt-6.3-astra` and bare `-m gpt-6.3-astra` failed too ("No LLM provider configured").
- `hermes --provider openai-codex -m gpt-6.3-astra -z …` worked; `--provider gemini -m gemini-4-neon` is accepted (asks for `GEMINI_API_KEY`); `--provider anthropic -m claude-opus-5-5` routes to Anthropic.
- So Hermes ids are `<hermes-provider>/<model>` (`anthropic/…`, `openai-codex/…`, `gemini/…`), and Hermes gets `providerArgs: ['--provider']`: a picked `gemini/gemini-4-neon` launches as `--provider gemini -m gemini-4-neon`. An id without `/` passes as plain `-m <id>`.
- Hermes headless takes the prompt as `-z`'s value, so `-z` moved to a new `headlessPromptArgs` that sits after the model flags.

### Detection (D1, D2)
Runs in main, on app start and from a **Refresh models** button (in the API Keys panel). Each source is independent; any failure → that source contributes nothing, no error shown.

| Source | Feeds | Needs key | How |
|---|---|---|---|
| `~/.codex/models_cache.json` | Codex, opencode (`openai/` prefix), Hermes (`openai-codex/` prefix) | no | read `models[].slug`, skip `visibility: hide` |
| `opencode models` | opencode | no | one id per line; spawn with a timeout (~10 s) |
| Anthropic `GET /v1/models` | Claude Code (bare id), opencode + Hermes (`anthropic/` prefix) | `ANTHROPIC` key | `x-api-key` header, `anthropic-version` header |
| Gemini `GET /v1beta/models` | opencode (`google/` prefix), Hermes (`gemini/` prefix) | Google key | `x-goog-api-key` header (not the `?key=` query, so it never lands in a URL log); keep models whose `supportedGenerationMethods` includes `generateContent`, strip the `models/` prefix |

- Result stored in state as `detectedModels: { [agentId]: string[]; fetchedAt: string }`. Not re-run on every modal open.
- Hermes' own `~/.hermes/provider_models_cache.json` is not used: stale (last refresh 2026-08) and needs `hermes model --refresh` to update.

### Merge + filter (D3)
- In `availableAgents`, for each built-in: `models = dedupe([...builtIn.models, ...detected[agent.id]])`. Built-ins stay first, in their order.
- A saved agent with a built-in's id still replaces it whole (#73 D1) — no detected ids merged into it.
- Drop before merge: `gpt-reserve`, `codex-auto-review`, anything matching `-healthcare`, and for Gemini anything that isn't a chat model (embedding, aqa, imagen, etc.) via the `generateContent` rule.
- `Custom…` free text unchanged.

### API Keys panel (D6)
- New section in `SECTION_GROUPS` (`src/components/UiSettingsPanel.vue`), next to Machine.
- Two rows: **Anthropic** and **Google (Gemini)**. Each: `<input type="password">`, Save, Clear, status text ("Saved · ••••abcd" / "Not set" / "Using ANTHROPIC_API_KEY from environment").
- Masked display shows the last 4 chars at most; the full key is never sent back to the renderer.
- Storage: encrypted with Electron `safeStorage` in its own file under `userData` (e.g. `api-keys.json` holding base64 ciphertext). Not in SQLite, so never synced or in DB backups.
- IPC surface: `apiKeys:set(provider, key)`, `apiKeys:clear(provider)`, `apiKeys:status()` → `{ provider, isSet, last4, source: 'settings' | 'env' | null }`. Nothing returns the key.
- `safeStorage.isEncryptionAvailable()` false → Save refuses with an inline error; no plain-text fallback.
- Lookup order: Settings key → env var (`ANTHROPIC_API_KEY`, `GEMINI_API_KEY`) → skip that source.
- Saving or clearing a key triggers a refresh.
- Keys are used only for model listing in this ticket.

### Secrets hygiene
- Add `.env` and `.env.*` to the repo `.gitignore`.
- No key in test fixtures, PRD, PR screenshots, or log lines. Errors from provider calls log status code only, never headers.

## Acceptance criteria
- Codex dropdown shows `gpt-6.3-astra`, `gpt-6.2-sol`, `gpt-6.2-astra`; opencode shows the `openai/` forms.
- `google/gemini-4-neon` selectable in opencode and Hermes.
- Hermes shows a model field; picking a model adds `-m <id>` to the launch command.
- A model listed by a source (but not in code) appears in that agent's dropdown after Refresh, no release.
- Built-ins first, no duplicates; failed or missing source → built-in list only, no error.
- `gpt-reserve`, `codex-auto-review`, `*-healthcare*` never shown.
- API Keys panel: save, masked status, clear, env fallback shown; renderer never receives a full key.
- `.env` / `.env.*` in `.gitignore`.
- Unit tests: codex cache parse, `opencode models` parse, Anthropic + Gemini response parse, merge/dedupe/filter rule, key lookup order.

## Files likely touched
- `src/shared/agents.ts` — list bump, Hermes `modelArgs`/`models`, merge in `availableAgents`
- `src/shared/projects.ts` — `detectedModels` on state
- `electron/` — new `modelDetection.ts`, new `apiKeys.ts` (safeStorage), IPC handlers + preload
- `src/components/UiSettingsPanel.vue` + new `ApiKeysSection.vue`
- `.gitignore`
- tests next to the new modules

## Out of scope
- Per-model pricing/capability metadata
- Detecting models for saved custom agents
- A `gemini` CLI built-in agent
- Passing saved keys to agent runs as env vars

## Open questions
None. (Gemini 4 Neon id comes from launch coverage + Vercel AI Gateway, not yet Google's docs — the Gemini API source corrects it automatically once a key is set.)
