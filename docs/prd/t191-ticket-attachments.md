# PRD — Ticket #191: Multimedia ticket attachments

## Context
- #54 added ticket images: png/jpg/jpeg/gif/webp, 20 MB cap, copied to `<userData>/attachments/<ticketId>/<uuid>.<ext>`, stored as `images_json`, listed in the agent prompt
- Ask: same section, renamed **Attachments**, also accepting video (mp4) and documents (pdf, md, txt, ...)

## Acceptance criteria
- [ ] Ticket modal section eyebrow reads **Attachments**; dropzone reads "Drag or paste files here"; New ticket modal same
- [ ] Field-visibility menu + accordion header say "Attachments" / "Links & Attachments"
- [ ] Accepted: images (png jpg jpeg gif webp), video (mp4), documents (pdf md txt json csv log)
- [ ] Picker, paste (Cmd+V) and drag-drop accept all of the above; anything else → "Not a supported file: <name>"
- [ ] Images keep thumbnails; mp4 shows a muted first-frame `<video>` thumbnail; documents show a tile with type badge + original filename
- [ ] Click any attachment → opens in OS default app (`shell.openPath`); × removes it and deletes the copy
- [ ] Original filename kept (documents are unreadable as `<uuid>.pdf`)
- [ ] Agent prompt block reads `Attachments (open each path to view it):`; no attachments → no block
- [ ] Existing tickets' images still show and still reach agents (no data migration)
- [ ] Clone ticket copies all attachment types; deleting a ticket deletes its folder (unchanged)
- [ ] Web mode (`electron/web/server.ts`) serves + uploads the new types

## Code today (verified on `f0a5c84`)
- Main: `electron/ticketImages.ts` — `IMAGE_EXTENSIONS` (:7), `MAX_IMAGE_BYTES` (:8), `EXTENSION_BY_MIME_TYPE` (:10), `addTicketImages` / `saveTicketImageBytes` / `removeTicketImage` / `copyTicketImages`; `resolveAttachmentPath` = traversal guard
- IPC: `ticket-images:pick` `electron/main.ts:199` (dialog filter :207), `ticket-images:save-bytes|remove|copy|open` `electron/ipcHandlers.ts:303-323`
- Scheme: `ticket-image://` handler `electron/main.ts:270` (`net.fetch` of the file URL); CSP `index.html:7` has `img-src ... ticket-image:`, no `media-src`
- Renderer: `src/components/board/TicketModal.vue:613-633` (section), `NewTicketModal.vue:142` (`accept=` image types) + `:147`; `imageFilesOf` `src/components/board/boardFormat.ts:17` (filters to images); shared attach flow `src/components/board/ticketImages.ts`
- Prompt: `src/shared/agents.ts:162`, test `src/shared/agents.test.ts:295`, eval prompt snapshots
- Web: MIME map `electron/web/server.ts:38`, body limit comment `:27` (20 MB base64 ≈ 27 MB), `/api/ticket-image/<path>` route `:298`

## Design
- Keep `Ticket.images` / `images_json` + `ticket-image` scheme + IPC names. Rename = schema migration + churn for zero user value; only user-facing strings change. ponytail: rename internals if they ever confuse someone
- One allowlist: `ATTACHMENT_EXTENSIONS` replaces `IMAGE_EXTENSIONS`, with a `kind` lookup (`image | video | document`) shared by main + renderer (`src/shared/`), so picker filter, `accept=`, `imageFilesOf`, and thumbnail choice can't drift
  - `imageFilesOf` → `attachmentFilesOf`: match by extension, not MIME (`.md` often arrives with empty `file.type`)
  - `saveTicketImageBytes` takes the filename too, derives extension from it; MIME map stays as fallback for nameless clipboard images
- Filename: store as `<ticketDir>/<uuid>/<sanitized-original-name>` (pasted bytes with no name → `pasted.<ext>`). Display = basename. `removeTicketImage` removes the file and its uuid dir. Old `<ticketDir>/<uuid>.<ext>` paths keep working (still inside root)
- Size caps: images 20 MB (unchanged); video + documents 100 MB. Raise web server body limit to match (~135 MB base64) [~70% confidence 100 MB is right — tune if real clips are bigger]
- Render by kind in both modals:
  - image → existing `<img>`
  - video → `<video :src muted preload="metadata">` in the thumb box, no controls (click opens OS player)
  - document → tile: extension badge + filename, truncated
- CSP: add `media-src 'self' blob: ticket-image:` (staged previews in New ticket modal use `blob:`)
- Web server MIME map: add `.mp4 video/mp4`, `.pdf application/pdf`, `.md/.txt/.log text/plain`, `.json application/json`, `.csv text/csv`
- Prompt label `Images` → `Attachments`; refresh `agents.test.ts` + eval prompt snapshots

## Risks
- Video thumbnail through `protocol.handle` + `net.fetch(file://)`: first frame only needs the start of the file, but if Chromium insists on Range requests the thumb may stay blank → fallback: render video as a document-style tile [~75% confidence `preload="metadata"` works without Range handling]
- Agents can't watch mp4; they get the path like any other file. Acceptable

## Out of scope
- In-app video player / PDF viewer / markdown preview (OS app opens them)
- Other video formats (mov, webm), office docs (docx, xlsx)
- Renaming DB column / IPC channels / scheme

## Tests
- `electron/ticketImages.test.ts`: accepts mp4/pdf/md, rejects unsupported ext, per-kind size cap, original filename kept + sanitized, remove deletes uuid dir, old flat paths still removable
- `boardFormat` test: `attachmentFilesOf` keeps `.md` with empty MIME, drops `.exe`
- `agents.test.ts`: `Attachments` block
- `server.test.ts`: serves `.pdf` with `application/pdf`
- Manual (isolated DB, per run-app-before-merge): attach png + mp4 + pdf + md via picker, paste, drop; thumbs render; click opens; clone copies all; delete removes folder
