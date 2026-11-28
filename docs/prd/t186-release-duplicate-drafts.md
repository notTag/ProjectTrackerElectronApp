# PRD — Ticket #186: Release run creates two draft GitHub releases for one tag

## Work location
- Branch: `t186-bug-release-run`
- Worktree: `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t186`
- PRD file: `docs/prd/t186-release-duplicate-drafts.md`

## Goal
One `mise run release:*` ends with exactly one draft release for the tag. It holds the zip, the dmg, `latest-mac.yml` and `Project-Tracker-<v>-arm64-mac.zip.blockmap`. Nobody has to fix it by hand, and differential auto-update works again.

## Two bugs, both must be fixed

### Bug 1: two drafts (publisher-cache race in electron-builder)
Checked in installed source (app-builder-lib 26.15.2, electron-publish 26.15.1):
- `app-builder-lib/out/publish/PublishManager.js:166-175` `getOrCreatePublisher`: a cache miss runs `await createPublisher(...)` and only then calls `nameToPublisher.set`. Two callers that arrive close together both miss and get two `GitHubPublisher`s.
- The two callers are the blockmap artifact (`differentialUpdateInfoBuilder.js:66-76`, whose publish task is queued and not awaited) and the zip artifact that comes right after it (`ArchiveTarget.js` `emitArtifactBuildCompleted`).
- `electron-publish/out/gitHubPublisher.js:20` gives each publisher its own `Lazy(getOrCreateRelease)`. `:58-70` lists the releases and returns the first **draft** whose `tag_name` is `v<version>` or `<version>`. When neither publisher finds one, each creates its own draft.
- If a draft already exists before electron-builder runs, both publishers reuse it. That is the fix.

### Bug 2: blockmap uploaded under the wrong name
- `ArchiveTarget.js:66` passes the raw `artifactName` (`Project Tracker-<v>-arm64-mac.zip`, with the space from `productName`) to `createBlockmap`. The zip goes through `computeSafeArtifactName` instead, which turns the space into `-`.
- GitHub turns the space into `.`, so the asset becomes `Project.Tracker-…zip.blockmap`. electron-updater asks for `<zip url>.blockmap`, gets a 404, and quietly falls back to a full download.
- Fixing only Bug 1 still leaves this bug, and the acceptance criteria require the `Project-Tracker-…` name.

## Changes

### 1. Pre-create the draft: new `scripts/ensure-release-draft.mjs`
- It runs inside the `release` npm script, after the build and before electron-builder:
  - `"release": "node scripts/check-release-env.mjs && bun run build && node scripts/ensure-release-draft.mjs && electron-builder --mac --publish always"`
  - It goes after the build, so a failed build leaves no empty draft. Each rerun reuses the draft anyway.
- Logic, which mirrors `gitHubPublisher.getOrCreateRelease`:
  - version = `package.json` `version`, tag = `v<version>`, owner/repo = `build.publish[0]`.
  - token = first set of `GITHUB_RELEASE_TOKEN`, `GH_TOKEN`, `GITHUB_TOKEN`. Export and reuse `GITHUB_TOKEN_NAMES` from `check-release-env.mjs`; don't redefine it.
  - `GET /repos/<owner>/<repo>/releases`, then find a release whose `tag_name` is the tag or the bare version.
    - The first matching release is a draft: log and exit 0, so reruns work.
    - The first matching release is published: exit 0 and log a warning. Leave it to electron-builder's existing handling, and create nothing.
    - None found: `POST /repos/<owner>/<repo>/releases` `{ tag_name, name: version, draft: true }`.
  - On a non-2xx response, exit 1 with the status and body. Better to abort than to fall back into the race.
- Use global `fetch` (Node 22), not `gh`. No new dependency, and it doesn't rely on `gh` being installed or on how `gh release view` handles drafts.
- Put the decision ("which existing release matches / create or not") in a pure exported function, and the network I/O in an `isRunDirectly` block, the same pattern as `check-release-env.mjs`.
- The `mise.toml` release tasks live in the parent `ProjectTracker/` dir, outside this repo, and need no change because they call `bun run release`.

### 2. Space-free artifact names in `package.json` `build`
- `build.mac.artifactName`: `Project-Tracker-${version}-${arch}-mac.${ext}`
- `build.dmg.artifactName`: `Project-Tracker-${version}-${arch}.${ext}`
- With these, the raw and safe names are the same, so the blockmap becomes `Project-Tracker-<v>-arm64-mac.zip.blockmap`. The published zip and dmg names don't change, and neither do the `latest-mac.yml` URLs, so auto-update from older versions keeps working.
- Local `dist/` filenames gain a `-`. Checked: `scripts/notarize-dmg.mjs` only tests `.endsWith('.dmg')`, and `scripts/open-packaged-app.mjs` finds the `.app` by `APP_NAME`, not by the zip or dmg name, so neither is affected.

### 3. Optional, not required for done
- File an upstream issue at electron-userland/electron-builder covering both bugs: cache the in-flight promise in `getOrCreatePublisher`, and pass the safe name to the mac `createBlockmap`.

## Tests
- `scripts/ensure-release-draft.test.mjs` (vitest, next to the existing `scripts/*.test.mjs`), testing the pure decision function:
  - draft with tag `v<v>` → reuse, no create
  - draft with bare `<v>` tag → reuse
  - published release with the tag → no create, warn
  - releases for other tags only → create
  - empty list → create
- `bun run test` and `bun run typecheck` pass.

## Verification (before merge)
1. `bun run dist` (no publish): `dist/` holds `Project-Tracker-<v>-arm64-mac.zip`, `Project-Tracker-<v>-arm64-mac.zip.blockmap` and `Project-Tracker-<v>-arm64.dmg`, and the blockmap name has no space.
2. Real release run (the next `mise run release:patch`, or a throwaway prerelease version):
   - Build log shows one `creating GitHub release` line at most. With the pre-created draft there should be none from electron-builder.
   - `gh api repos/notTag/ProjectTrackerElectronApp/releases` shows one draft for the tag with zip, dmg, `latest-mac.yml` and `Project-Tracker-<v>-arm64-mac.zip.blockmap`.
3. Auto-update: install the previous version, publish the draft, and confirm the update is found and applied. The updater log should show the blockmap fetched, with no 404 and no fallback to a full download.
- Step 2 needs real publish credentials and makes a real release, so the user or orchestrator runs it. The dev lane can finish steps 1 and the tests by itself.

## Acceptance criteria
- A release run ends with exactly one release for the tag, holding the zip, the dmg, `latest-mac.yml` and the zip `.blockmap` under the `Project-Tracker-…` name.
- No manual blockmap re-upload or draft deletion.
- Auto-update from the previous version still works against the published release.

## Out of scope
- Auto-publishing the draft. That stays a manual or orchestrator step.
- Patching electron-builder (`bun patch`). The pre-create step avoids the race without touching the dependency.
- Windows and Linux targets.
