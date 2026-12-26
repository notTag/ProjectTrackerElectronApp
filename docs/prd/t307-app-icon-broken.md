# #307 — App icon is garbled at small sizes

## What
Fix the packaged app's icon so it is clean at every size macOS draws it, starting with Finder list view.

## Who
Everyone who installs Project999 on a Mac.

## Problem
In Finder list view, `Project999.app` shows a square of coloured noise instead of the stopwatch icon. It makes a signed, notarized app look corrupt.

This corrects the Idea notes, which read the screenshot as the generic macOS icon. Enlarged, it is noise in the icon's place. At large sizes the installed icon is correct.

## Cause
A bug in electron-builder's PNG-to-icns conversion, not a stale icon cache and not the #302 rename.
- `bun.lock` pins electron-builder 26.15.2. `build.mac.icon` is a PNG, so electron-builder generates the `.icns`.
- 26.15.2 changed the converter and broke the 16 px and 32 px non-Retina entries: https://github.com/electron-userland/electron-builder/issues/9940
- The issue names 26.15.1 as the last good version. The maintainer says the fix shipped in 26.15.5.

Confidence ~95%: version, setup and symptom all match, but the entries inside the installed `.icns` were not inspected. Step 2 below settles it.

## How it should work
- The stopwatch icon is recognisable at 16, 32, 128, 256 and 512 pt, at 1x and 2x.
- Same artwork, same bundle id, no runtime code change.

## Implementation
1. In `package.json`, raise `electron-builder` to `^26.15.5` or later within v26, then `bun install` to update `bun.lock`. Check that `app-builder-lib` and `dmg-builder` moved with it.
2. Build the package and check the generated icon (see Verification).
3. Only if the small sizes are still wrong: build an `.icns` from `assets/app-icon.png` with Apple's `sips` and `iconutil`, commit it as `assets/app-icon.icns`, and point `build.mac.icon` at it. Remove `assets/app-icon.icns` from `.gitignore`, or it won't be committed. Keep the PNG: the Dock and About panel load it at runtime (`electron/main.ts`).

**Do not add the LaunchServices step from the Idea notes** (`lsregister` in the first-launch migration). It would not repair a bad `.icns`.

## Verification
- `iconutil --convert iconset <app>/Contents/Resources/icon.icns --output <temp>.iconset` lists `icon_16x16.png` and `icon_32x32.png`, and both look right when opened.
- Finder list view shows the clean icon for the new build. If an old image lingers, `touch` the app or relaunch Finder before calling it a failure.
- `bun run test` and `bun run typecheck` pass.
- The version bump touches the release tool, so confirm the `.dmg` and `.zip` still build, sign and notarize.
- Add one line to `docs/packaged-smoke-test.md`: check the app icon in Finder list view.

## Acceptance criteria
- [ ] Generated `.icns` has valid 16×16 and 32×32 entries
- [ ] Finder list and icon view show the stopwatch icon
- [ ] Dock, ⌘-Tab and About panel still show the stopwatch icon
- [ ] `bun run dist` produces a signed, notarized `.dmg` and `.zip`
- [ ] Smoke test includes the small-icon check

## Release
Version 0.12.0 users stay affected until they install the next release. After release, check the icon on both an auto-update from 0.12.0 and a fresh DMG install.

## Out of scope
- New icon artwork
- Removing old `Project Tracker.app` LaunchServices records: stale entries exist, but they don't cause this bug

## Design
Not needed. Next Lane rule 2 matches: this is a packaging fix with no change to artwork, layout or UX.

## Branch / worktree
- Branch: `t307-the-app-icon`
- Worktree: `/Users/nicktag/Code/Projects/ProjectTracker/electron-app/.worktrees/t307`

## Open questions
None
