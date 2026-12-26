import { isContextFilePath } from '@/shared/projectTypes'

export const markdownFileTip =
  'Additional context, added after the prompt at launch. It does not replace the prompt. Supports .md or .txt file extensions.'

export const contextFileError = (filePath: string | undefined) =>
  isContextFilePath(filePath ?? '') ? '' : 'Must end in .md or .txt, or it is skipped at launch.'
