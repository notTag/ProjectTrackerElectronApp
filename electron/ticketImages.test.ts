import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  addTicketImages,
  attachmentsRootOf,
  copyTicketImages,
  removeTicketImage,
  removeTicketImages,
  resolveAttachmentPath,
  saveTicketImageBytes
} from './ticketImages.js'

const MEGABYTE = 1024 * 1024

describe('ticket attachments', () => {
  let scratch: string
  let attachmentsRoot: string
  let sourceImage: string

  const writeSource = (fileName: string, content = 'bytes') => {
    const sourcePath = path.join(scratch, fileName)
    writeFileSync(sourcePath, content)
    return sourcePath
  }

  const sizedSource = (fileName: string, byteCount: number) => {
    const sourcePath = writeSource(fileName, '')
    truncateSync(sourcePath, byteCount)
    return sourcePath
  }

  beforeEach(() => {
    scratch = mkdtempSync(path.join(tmpdir(), 'ticket-images-'))
    attachmentsRoot = attachmentsRootOf(path.join(scratch, 'userData'))
    sourceImage = writeSource('Screen Shot.PNG', 'png-bytes')
  })

  afterEach(() => rmSync(scratch, { recursive: true, force: true }))

  it('copies into its own folder under the ticket, keeping the original name', () => {
    const [imagePath] = addTicketImages(attachmentsRoot, 'ticket-1', [sourceImage])
    rmSync(sourceImage)

    expect(path.dirname(path.dirname(imagePath))).toBe(path.join(attachmentsRoot, 'ticket-1'))
    expect(path.basename(imagePath)).toBe('Screen Shot.PNG')
    expect(readFileSync(imagePath, 'utf8')).toBe('png-bytes')
  })

  it('accepts video and documents', () => {
    const sources = ['clip.mp4', 'spec.pdf', 'notes.md', 'readme.txt', 'data.json', 'rows.csv', 'run.log'].map((name) =>
      writeSource(name)
    )
    const attachedNames = addTicketImages(attachmentsRoot, 'ticket-1', sources).map((attachedPath) => path.basename(attachedPath))
    expect(attachedNames).toEqual(['clip.mp4', 'spec.pdf', 'notes.md', 'readme.txt', 'data.json', 'rows.csv', 'run.log'])
  })

  it('copies a ticket\'s attachments into another ticket so deleting the first keeps them', () => {
    const [originalImage] = addTicketImages(attachmentsRoot, 'ticket-1', [sourceImage])
    const [clonedImage] = copyTicketImages(attachmentsRoot, 'ticket-2', [originalImage])
    removeTicketImages(attachmentsRoot, 'ticket-1')

    expect(path.dirname(path.dirname(clonedImage))).toBe(path.join(attachmentsRoot, 'ticket-2'))
    expect(readFileSync(clonedImage, 'utf8')).toBe('png-bytes')
  })

  it('refuses to copy a path outside the attachments folder', () => {
    expect(() => copyTicketImages(attachmentsRoot, 'ticket-2', [sourceImage])).toThrow()
    expect(existsSync(path.join(attachmentsRoot, 'ticket-2'))).toBe(false)
  })

  it('rejects an unsupported file without copying any of the selection', () => {
    const program = writeSource('setup.exe')

    expect(() => addTicketImages(attachmentsRoot, 'ticket-1', [sourceImage, program])).toThrow(
      'Not a supported file: setup.exe'
    )
    expect(existsSync(path.join(attachmentsRoot, 'ticket-1'))).toBe(false)
  })

  it('caps images at 20 MB and video or documents at 100 MB', () => {
    const bigImage = sizedSource('big.png', 20 * MEGABYTE + 1)
    const bigVideo = sizedSource('big.mp4', 100 * MEGABYTE + 1)
    const allowedVideo = sizedSource('ok.mp4', 20 * MEGABYTE + 1)

    expect(() => addTicketImages(attachmentsRoot, 'ticket-1', [bigImage])).toThrow('larger than 20 MB')
    expect(() => addTicketImages(attachmentsRoot, 'ticket-1', [bigVideo])).toThrow('larger than 100 MB')
    expect(addTicketImages(attachmentsRoot, 'ticket-1', [allowedVideo])).toHaveLength(1)
  })

  it('saves bytes under their file name, sanitized', () => {
    const documentPath = saveTicketImageBytes(attachmentsRoot, 'ticket-1', new Uint8Array([1, 2, 3]), 'a:b/../plan.md', '')
    expect(path.basename(documentPath)).toBe('plan.md')
    expect([...readFileSync(documentPath)]).toEqual([1, 2, 3])

    const decomposedName = 're\u0301sume\u0301 (1) & co.pdf'
    const oddNamePath = saveTicketImageBytes(attachmentsRoot, 'ticket-1', new Uint8Array(1), decomposedName, '')
    expect(path.basename(oddNamePath)).toBe('r\u00e9sum\u00e9 (1) & co.pdf')
  })

  it('leaves no attachment folders behind when a copy fails', () => {
    const unreadableSource = path.join(scratch, 'folder.png')
    mkdirSync(unreadableSource)
    expect(() => addTicketImages(attachmentsRoot, 'ticket-1', [sourceImage, unreadableSource])).toThrow()
    const ticketDirectory = path.join(attachmentsRoot, 'ticket-1')
    const leftovers = existsSync(ticketDirectory) ? readdirSync(ticketDirectory) : []
    expect(leftovers).toEqual([])
  })

  it('names nameless pasted images from their mime type and rejects unknown types', () => {
    const imagePath = saveTicketImageBytes(attachmentsRoot, 'ticket-1', new Uint8Array([1]), '', 'image/jpeg')
    expect(path.basename(imagePath)).toBe('pasted.jpg')
    expect(() => saveTicketImageBytes(attachmentsRoot, 'ticket-1', new Uint8Array(1), 'x.svg', 'image/svg+xml')).toThrow(
      'Not a supported file: x.svg'
    )
  })

  it('refuses ticket ids and paths that escape the attachments folder', () => {
    expect(() => addTicketImages(attachmentsRoot, '../escape', [sourceImage])).toThrow('Invalid ticket id')
    expect(() => removeTicketImage(attachmentsRoot, 'ticket-1', sourceImage)).toThrow()
    expect(existsSync(sourceImage)).toBe(true)

    const otherTicketImage = saveTicketImageBytes(attachmentsRoot, 'ticket-2', new Uint8Array(1), 'a.png', 'image/png')
    expect(() => removeTicketImage(attachmentsRoot, 'ticket-1', otherTicketImage)).toThrow()
    expect(existsSync(otherTicketImage)).toBe(true)

    expect(resolveAttachmentPath(attachmentsRoot, `${attachmentsRoot}/../secret.png`)).toBeNull()
    expect(resolveAttachmentPath(attachmentsRoot, attachmentsRoot)).toBeNull()
    expect(resolveAttachmentPath(attachmentsRoot, otherTicketImage)).toBe(otherTicketImage)
  })

  it('removes one attachment with its folder, then the whole ticket folder', () => {
    const [first, second] = addTicketImages(attachmentsRoot, 'ticket-1', [sourceImage, sourceImage])
    removeTicketImage(attachmentsRoot, 'ticket-1', first)
    expect(existsSync(path.dirname(first))).toBe(false)
    expect(existsSync(second)).toBe(true)

    removeTicketImages(attachmentsRoot, 'ticket-1')
    expect(existsSync(path.join(attachmentsRoot, 'ticket-1'))).toBe(false)
  })

  it('still removes an image saved flat in the ticket folder before #191', () => {
    const ticketDirectory = path.join(attachmentsRoot, 'ticket-1')
    mkdirSync(ticketDirectory, { recursive: true })
    const legacyImage = path.join(ticketDirectory, 'legacy-uuid.png')
    writeFileSync(legacyImage, 'png-bytes')
    const [current] = addTicketImages(attachmentsRoot, 'ticket-1', [sourceImage])

    removeTicketImage(attachmentsRoot, 'ticket-1', legacyImage)
    expect(existsSync(legacyImage)).toBe(false)
    expect(existsSync(current)).toBe(true)
  })
})
