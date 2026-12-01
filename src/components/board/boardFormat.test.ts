import { describe, expect, it } from 'vitest'
import { attachmentFilesOf } from './boardFormat'

const fileListOf = (files: File[]) => ({ files }) as unknown as DataTransfer

describe('attachmentFilesOf', () => {
  it('keeps supported files by extension even with an empty mime type', () => {
    const notes = new File(['# hi'], 'notes.md', { type: '' })
    const clip = new File([''], 'clip.MP4', { type: 'video/mp4' })
    const { supported, unsupportedError } = attachmentFilesOf(fileListOf([notes, clip]))
    expect(supported).toEqual([notes, clip])
    expect(unsupportedError).toBeNull()
  })

  it('drops unsupported files and names them', () => {
    const screenshot = new File([''], 'image.png', { type: 'image/png' })
    const program = new File([''], 'setup.exe', { type: 'application/octet-stream' })
    const archive = new File([''], 'src.zip', { type: 'application/zip' })
    const photo = new File([''], 'IMG_1.HEIC', { type: 'image/heic' })
    const { supported, unsupportedError } = attachmentFilesOf(fileListOf([screenshot, program, archive, photo]))
    expect(supported).toEqual([screenshot])
    expect(unsupportedError).toBe('Not a supported file: setup.exe, src.zip, IMG_1.HEIC')
  })
})
