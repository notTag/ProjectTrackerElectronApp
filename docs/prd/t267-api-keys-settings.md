# PRD — #267 API Keys Settings panel updates

Branch `t267-api-keys-settings` · worktree `.worktrees/t267` · labels ui, feature, settings

## Verdicts
- PRD required: yes. Three new providers touch the shared provider list, the encrypted key store, model detection (three new HTTP sources, two new parsers, one new bucket) and the renderer, plus a new icon map
- Design lane: not needed. "Design needed: light" is one ~16px monochrome icon before each row label. The ticket already fixes size, color (`currentColor`), position, a11y and sourcing, and the row layout doesn't change. Next lane: In Development

## What we're building
⚙ Settings → 🔑 API Keys grows from 2 rows to 5, and every row gets a brand icon:

| Row label | Provider id | Env fallback | Models endpoint | Auth header | Feeds |
| --- | --- | --- | --- | --- | --- |
| Anthropic | `anthropic` | `ANTHROPIC_API_KEY` | existing | existing | unchanged |
| Google (Gemini) | `gemini` | `GEMINI_API_KEY` | existing | existing | unchanged |
| OpenAI | `openai` | `OPENAI_API_KEY` | `GET https://api.openai.com/v1/models` | `Authorization: Bearer <key>` | opencode `openai/…` |
| xAI (Grok) | `xai` | `XAI_API_KEY` | `GET https://api.x.ai/v1/models` | `Authorization: Bearer <key>` | opencode `xai/…` |
| Jev (TypeSafe) | `jev` | `TYPESAFE_API_KEY` | `GET https://api.typesafe.ai/v1/models` | `Authorization: Bearer <key>` | `jev` bucket only (no agent) |

Keys stay list-models-only, encrypted with `safeStorage` in `<userData>/api-keys.json`, never in SQLite, never sent to the renderer.

## Who it's for
The board owner who runs agents through opencode (and later Jev, #89) and wants each provider's current model list in the model dropdowns without hand-typing IDs.

## Problem it solves
- opencode can route to OpenAI API and xAI models, but the dropdown only knows OpenAI models from the Codex cache and has no xAI models at all
- Jev (#89) needs its model list (`jev-latest`, `jev-1.14.0`, …) before it can become an agent. Storing the key and detecting the models now makes #89 a dropdown wiring change
- Rows are text-only. With five providers, an icon makes each row easy to find at a glance

## How it works

### Provider list (one change per file)
- `src/shared/apiKeys.ts`: `API_KEY_PROVIDERS = ['anthropic', 'gemini', 'openai', 'xai', 'jev']`. Order = row order
- `electron/apiKeys.ts` `ENV_VARIABLES`: add `openai: 'OPENAI_API_KEY'`, `xai: 'XAI_API_KEY'`, `jev: 'TYPESAFE_API_KEY'`. No other store change. `Record<ApiKeyProvider, …>` makes the compiler flag any missed map
- `ApiKeysSettings.vue`: add the three `PROVIDER_LABELS` and the three `drafts` keys. Better: build `drafts` from `API_KEY_PROVIDERS` (`Object.fromEntries(API_KEY_PROVIDERS.map((provider) => [provider, '']))`) so a sixth provider never needs this edit
- `electron/main.ts` `refreshModelDetection`: build `keys` from `API_KEY_PROVIDERS` the same way, instead of listing each provider by hand. `DetectionKeys` becomes `Partial<Record<ApiKeyProvider, string>>`
- IPC (`setApiKey` / `clearApiKey`) already validates with `isApiKeyProvider`, so the new ids pass with no IPC change

### Model detection (`electron/modelDetection.ts`)
- `SourceModels` gains `openai`, `xai`, `jev` (all `string[]`). `detectModels` fetches them in the same `Promise.all`, each wrapped in `orNothing` and skipped when there's no key. Same 10s timeout, same `fetchJson`
- New pure parsers, exported for tests:
  - `openaiModelIds(body)`: `data[].id`, dropping non-chat models by ID prefix: `text-embedding-`, `tts-`, `whisper-`, `dall-e-`, `omni-moderation-`, `text-moderation-`, `gpt-image-`, `sora-`, plus IDs containing `-transcribe`, `-tts`, `-realtime`, `-audio`, `-search-`. One `NON_CHAT_OPENAI_PATTERNS` list, so a new family is a one-line add
  - `xaiModelIds(body)`: `data[].id` (OpenAI-shaped response), dropping `grok-imagine-*` (image/video)
  - `jevModelIds(body)`: `models[].name`. Keep aliases such as `jev-latest`
- `modelsByAgent`:
  - opencode = `[...opencode, ...prefixed('openai', codex), ...prefixed('openai', openai), ...prefixed('xai', xai), ...prefixed('anthropic', anthropic), ...prefixed('google', gemini)]`, de-duplicated with a `Set` keeping first-seen order. This drops the overlap between opencode's own `openai/…` list, the Codex-cache slugs and the OpenAI API list
  - claude-code, codex, hermes: unchanged. Hermes keeps `openai-codex/` (out of scope)
  - `jev: jev`: a new key in the returned `DetectedModels`. `availableAgents` looks up detected models by built-in agent id only, so no dropdown shows them until #89 adds a `jev` agent
- Prefixes verified: `xai` is opencode's provider id for xAI (models.dev catalog, env `XAI_API_KEY`). opencode on this machine lists only `openai/` and `opencode/` today because xAI isn't configured there
- Failures stay silent: any source error → that source contributes nothing, as today

### Icons — as built (PR #303)
- Shipped as `src/components/icons/ProviderIcon.vue` (prop `provider`), matching the existing icon-component pattern. Templated SVG, no `v-html`, so the `providerIcons.ts` string map below was not needed
- Anthropic + Gemini: Simple Icons CC0 paths. OpenAI, xAI, Jev: monochrome letter glyphs (OpenAI was dropped from Simple Icons, xAI was never in it, Jev has no clean mark)
- Size, `currentColor`, `aria-hidden` and placement match the plan below

### Icons — original plan (`src/components/providerIcons.ts`)
- `export const PROVIDER_ICONS: Record<ApiKeyProvider, string>`: one inline `<svg viewBox="0 0 24 24" fill="currentColor" width="16" height="16" aria-hidden="true" focusable="false"><path d="…"/></svg>` string per provider. Single path, monochrome, no gradients, no `<text>`
- Sources: Anthropic, Google Gemini, OpenAI, xAI marks from Simple Icons (CC0 path data) where it still ships them, else the brand's own press kit. Each mark is used only to identify that provider's key row (nominative use). Check each brand's guidelines when copying. If a mark is missing or its terms forbid this use, fall back to a letter glyph like Jev's
- Jev: jevai.net has no usable mark (its `favicon.svg` is a gradient square with a `<text>` letter). Use a monochrome "J" path glyph, drawn as a path, not `<text>`, so it renders the same without fonts
- Render in the row label before the text: `<span class="provider-icon" v-html="PROVIDER_ICONS[provider]" />{{ PROVIDER_LABELS[provider] }}`. `v-html` reads a compile-time constant, never user input, so no sanitizer. The label text stays the accessible name
- Style: the label's first line becomes `display: inline-flex; align-items: center; gap: 6px` (wrap icon + text in a span so the input still sits on its own grid row). Icon inherits `color`, so it follows every theme

### Unchanged behavior
Save / Clear / status text (`Saved · ••••1234`, `Using <ENV> from environment`, `Not set`), `MIN_KEY_LENGTH_TO_REVEAL_LAST_FOUR`, encryption, error banner, and Save/Clear re-running `models.refresh()` all apply to the new rows with no new code.

## Acceptance criteria
- Five rows in order: Anthropic, Google (Gemini), OpenAI, xAI (Grok), Jev (TypeSafe), each with a ~16px `currentColor` icon before the label, `aria-hidden`
- Each new row saves, masks, clears and falls back to its env var exactly like the existing rows
- With an OpenAI key, opencode's dropdown gains `openai/<id>` chat models with no duplicate entries and no embedding/tts/whisper/dall-e/moderation/image models
- With an xAI key, opencode's dropdown gains `xai/<id>` models, no `grok-imagine-*`
- With a Jev key, `models.detected.jev` holds the model names, and no agent dropdown changes
- A bad or missing key for any provider leaves the other sources' models intact
- Tests:
  - `electron/apiKeys.test.ts`: env fallback for `OPENAI_API_KEY`, `XAI_API_KEY`, `TYPESAFE_API_KEY`; `statuses()` returns five entries in order
  - `electron/modelDetection.test.ts`: `openaiModelIds` (filters non-chat), `xaiModelIds` (filters imagine), `jevModelIds` (reads `models[].name`, tolerates a malformed body → `[]`), and `modelsByAgent` (opencode gets `openai/` + `xai/` once each, de-duplicated against the Codex slugs; `jev` bucket present; Hermes unchanged)
- `feature-map.md`: §3.5 API Keys bullet (~line 398) lists five providers, their env vars and the icons; the model-detection section (~line 733) lists the three new sources and the `jev` bucket

## Out of scope
- Running agents with these keys (list-models-only)
- Hermes routing for OpenAI/xAI API models
- Colored or multi-tone logos, any icon library dependency
- Calling Jev (`POST /v1/systemone`), Jev as an agent (#89), Jev lane routing (#172)

## Files
- `src/shared/apiKeys.ts`, `electron/apiKeys.ts`, `electron/apiKeys.test.ts`
- `electron/modelDetection.ts`, `electron/modelDetection.test.ts`, `electron/main.ts`
- `src/components/ApiKeysSettings.vue`, `src/components/providerIcons.ts` (new)
- `feature-map.md`

## References
- Jev models: https://docs.typesafe.ai/models · OpenAPI https://api.typesafe.ai/openapi.json (`GET /v1/models` → `ModelMetadataList { models: [{ name, description, release_date }] }`, HTTP Bearer)
- Prior work: `docs/prd/t248-new-model-support.md` (API Keys panel + model detection)
