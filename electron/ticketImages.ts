import { randomUUID } from 'node:crypto'
import { copyFileSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { assertSupportedAttachment, attachmentNameFor } from '../src/shared/attachments.js'

export const attachmentsRootOf = (userDataPath: string) => path.join(userDataPath, 'attachments')

const isInsideDirectory = (target: string, directory: string) => {
  const relativePath = path.relative(directory, target)
  return relativePath !== '' && !relativePath.startsWith('..') && !path.isAbsolute(relativePath)
}

const ticketDirectoryOf = (attachmentsRoot: string, ticketId: string) => {
  if (!/^[A-Za-z0-9_-]+$/.test(ticketId)) throw new Error('Invalid ticket id.')
  return path.join(attachmentsRoot, ticketId)
}

export const resolveAttachmentPath = (attachmentsRoot: string, candidatePath: string) => {
  const resolvedPath = path.resolve(candidatePath)
  return isInsideDirectory(resolvedPath, attachmentsRoot) ? resolvedPath : null
}

const safeFileNameOf = (fileName: string) => {
  const baseName = path.basename(fileName).normalize('NFC')
  return baseName.replace(/[\u0000-\u001f\\/:]/g, '_')
}

const writeAttachment = (ticketDirectory: string, fileName: string, write: (attachmentPath: string) => void) => {
  const attachmentDirectory = path.join(ticketDirectory, randomUUID())
  const attachmentPath = path.join(attachmentDirectory, safeFileNameOf(fileName))
  try {
    mkdirSync(attachmentDirectory, { recursive: true })
    write(attachmentPath)
  } catch (error) {
    rmSync(attachmentDirectory, { recursive: true, force: true })
    throw error
  }
  return attachmentPath
}

const removeAttachmentDirectories = (attachmentPaths: string[]) =>
  attachmentPaths.forEach((attachmentPath) => rmSync(path.dirname(attachmentPath), { recursive: true, force: true }))

export const addTicketImages = (attachmentsRoot: string, ticketId: string, sourcePaths: string[]) => {
  const ticketDirectory = ticketDirectoryOf(attachmentsRoot, ticketId)
  sourcePaths.forEach((sourcePath) => {
    const byteCount = statSync(sourcePath).size
    assertSupportedAttachment(sourcePath, byteCount)
  })
  const attachmentPaths: string[] = []
  try {
    for (const sourcePath of sourcePaths) {
      const copySource = (attachmentPath: string) => copyFileSync(sourcePath, attachmentPath)
      attachmentPaths.push(writeAttachment(ticketDirectory, sourcePath, copySource))
    }
  } catch (error) {
    removeAttachmentDirectories(attachmentPaths)
    throw error
  }
  return attachmentPaths
}

export const saveTicketImageBytes = (
  attachmentsRoot: string,
  ticketId: string,
  bytes: Uint8Array,
  fileName: string,
  mimeType: string
) => {
  const attachmentName = attachmentNameFor(fileName, mimeType)
  assertSupportedAttachment(attachmentName, bytes.byteLength)
  const ticketDirectory = ticketDirectoryOf(attachmentsRoot, ticketId)
  const writeBytes = (attachmentPath: string) => writeFileSync(attachmentPath, bytes)
  return writeAttachment(ticketDirectory, attachmentName, writeBytes)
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
