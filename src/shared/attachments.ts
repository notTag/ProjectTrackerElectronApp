export type AttachmentKind = 'image' | 'video' | 'document'

const KIND_BY_EXTENSION = new Map<string, AttachmentKind>(Object.entries({
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  gif: 'image',
  webp: 'image',
  mp4: 'video',
  pdf: 'document',
  md: 'document',
  txt: 'document',
  json: 'document',
  csv: 'document',
  log: 'document'
} satisfies Record<string, AttachmentKind>))

export const ATTACHMENT_EXTENSIONS = [...KIND_BY_EXTENSION.keys()]

export const ATTACHMENT_INPUT_ACCEPT = ATTACHMENT_EXTENSIONS.map((extension) => `.${extension}`).join(',')

export const attachmentNameOf = (filePath: string) => filePath.split(/[\\/]/).pop() ?? filePath

export const attachmentExtensionOf = (filePath: string) => {
  const fileName = attachmentNameOf(filePath)
  const dotIndex = fileName.lastIndexOf('.')
  return dotIndex > 0 ? fileName.slice(dotIndex + 1).toLowerCase() : ''
}

export const attachmentKindOf = (filePath: string): AttachmentKind | undefined =>
  KIND_BY_EXTENSION.get(attachmentExtensionOf(filePath))

export const unsupportedFileMessage = (fileName: string) => `Not a supported file: ${fileName}`

const PASTED_EXTENSION_BY_MIME_TYPE: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp'
}

export const attachmentNameFor = (fileName: string, mimeType: string) => {
  const pastedExtension = PASTED_EXTENSION_BY_MIME_TYPE[mimeType]
  const needsPastedName = !attachmentKindOf(fileName) && pastedExtension
  return needsPastedName ? `pasted.${pastedExtension}` : fileName
}

const MEGABYTE = 1024 * 1024
const MAX_BYTES_BY_KIND: Record<AttachmentKind, number> = {
  image: 20 * MEGABYTE,
  video: 100 * MEGABYTE,
  document: 100 * MEGABYTE
}

export const assertSupportedAttachment = (filePath: string, byteCount: number) => {
  const fileName = attachmentNameOf(filePath)
  const kind = attachmentKindOf(fileName)
  if (!kind) throw new Error(unsupportedFileMessage(fileName))
  const maxBytes = MAX_BYTES_BY_KIND[kind]
  const maxMegabytes = maxBytes / MEGABYTE
  if (byteCount > maxBytes) throw new Error(`${fileName} is larger than ${maxMegabytes} MB.`)
}
