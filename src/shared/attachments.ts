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
