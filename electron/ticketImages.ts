import { randomUUID } from 'node:crypto'
import { copyFileSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { attachmentKindOf, unsupportedFileMessage, type AttachmentKind } from '../src/shared/attachments.js'

// Copies live under <userData>/attachments/<ticketId>/<uuid>/<original name> so
// moving or deleting the original never breaks the ticket, the agent prompt can
// list absolute paths, and documents keep a readable name.
const MEGABYTE = 1024 * 1024
const MAX_BYTES_BY_KIND: Record<AttachmentKind, number> = {
  image: 20 * MEGABYTE,
  video: 100 * MEGABYTE,
  document: 100 * MEGABYTE
}

const EXTENSION_BY_MIME_TYPE: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp'
}

export const attachmentsRootOf = (userDataPath: string) => path.join(userDataPath, 'attachments')

const isInsideDirectory = (target: string, directory: string) => {
  const relativePath = path.relative(directory, target)
  return relativePath !== '' && !relativePath.startsWith('..') && !path.isAbsolute(relativePath)
}

// Ticket ids are UUIDs; anything with a separator or ".." would escape the root.
const ticketDirectoryOf = (attachmentsRoot: string, ticketId: string) => {
  if (!/^[A-Za-z0-9_-]+$/.test(ticketId)) throw new Error('Invalid ticket id.')
  return path.join(attachmentsRoot, ticketId)
}

// The resolved path when it is an attachment file, else null. Every IPC and
// protocol entry point goes through this, so a renderer-supplied path can never
// read, open or delete anything outside the attachments folder.
export const resolveAttachmentPath = (attachmentsRoot: string, candidatePath: string) => {
  const resolvedPath = path.resolve(candidatePath)
  return isInsideDirectory(resolvedPath, attachmentsRoot) ? resolvedPath : null
}

const safeFileNameOf = (fileName: string) => path.basename(fileName).replace(/[^\p{L}\p{N}._\- ]/gu, '_')

const newAttachmentPath = (ticketDirectory: string, fileName: string) => {
  const attachmentDirectory = path.join(ticketDirectory, randomUUID())
  mkdirSync(attachmentDirectory, { recursive: true })
  return path.join(attachmentDirectory, safeFileNameOf(fileName))
}

const assertSupportedAttachment = (fileName: string, byteCount: number) => {
  const kind = attachmentKindOf(fileName)
  if (!kind) throw new Error(unsupportedFileMessage(path.basename(fileName)))
  const maxBytes = MAX_BYTES_BY_KIND[kind]
  if (byteCount > maxBytes) throw new Error(`${path.basename(fileName)} is larger than ${maxBytes / MEGABYTE} MB.`)
}

// All sources are checked before any copy, so a bad file in the selection
// leaves no partial set of orphans behind.
export const addTicketImages = (attachmentsRoot: string, ticketId: string, sourcePaths: string[]) => {
  const ticketDirectory = ticketDirectoryOf(attachmentsRoot, ticketId)
  sourcePaths.forEach((sourcePath) => assertSupportedAttachment(sourcePath, statSync(sourcePath).size))
  return sourcePaths.map((sourcePath) => {
    const attachmentPath = newAttachmentPath(ticketDirectory, path.basename(sourcePath))
    copyFileSync(sourcePath, attachmentPath)
    return attachmentPath
  })
}

const fileNameForBytes = (fileName: string, mimeType: string) => {
  const pastedExtension = EXTENSION_BY_MIME_TYPE[mimeType]
  const needsPastedName = !attachmentKindOf(fileName) && pastedExtension
  return needsPastedName ? `pasted.${pastedExtension}` : fileName
}

// Pasted, dropped or browser-picked files, which have bytes but no file path.
export const saveTicketImageBytes = (
  attachmentsRoot: string,
  ticketId: string,
  bytes: Uint8Array,
  fileName: string,
  mimeType: string
) => {
  const attachmentName = fileNameForBytes(fileName, mimeType)
  assertSupportedAttachment(attachmentName, bytes.byteLength)
  const attachmentPath = newAttachmentPath(ticketDirectoryOf(attachmentsRoot, ticketId), attachmentName)
  writeFileSync(attachmentPath, bytes)
  return attachmentPath
}

export const removeTicketImage = (attachmentsRoot: string, ticketId: string, imagePath: string) => {
  const ticketDirectory = ticketDirectoryOf(attachmentsRoot, ticketId)
  const resolvedPath = resolveAttachmentPath(ticketDirectory, imagePath)
  if (!resolvedPath) throw new Error('File is not attached to this ticket.')
  const attachmentDirectory = path.dirname(resolvedPath)
  const isLegacyFlatPath = attachmentDirectory === ticketDirectory
  rmSync(isLegacyFlatPath ? resolvedPath : attachmentDirectory, { recursive: true, force: true })
}

export const removeTicketImages = (attachmentsRoot: string, ticketId: string) =>
  rmSync(ticketDirectoryOf(attachmentsRoot, ticketId), { recursive: true, force: true })

export const copyTicketImages = (attachmentsRoot: string, ticketId: string, imagePaths: string[]) => {
  const attachmentPaths = imagePaths.map((imagePath) => {
    const attachmentPath = resolveAttachmentPath(attachmentsRoot, imagePath)
    if (!attachmentPath) throw new Error('Not a ticket attachment.')
    return attachmentPath
  })
  return addTicketImages(attachmentsRoot, ticketId, attachmentPaths)
}
