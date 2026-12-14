import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

import type { ApiKeyProvider } from '../src/shared/apiKeys.js'
import type { DetectedModels, ModelDetection } from '../src/shared/projectTypes.js'
import { agentSearchPath } from './agentRun.js'

const SOURCE_TIMEOUT_MS = 10_000
const INTERNAL_SLUGS = new Set(['gpt-reserve', 'codex-auto-review'])
const ANTHROPIC_MODELS_URL = 'https://api.anthropic.com/v1/models?limit=1000'
const ANTHROPIC_API_VERSION = '2023-06-01'
const GEMINI_MODELS_URL = 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000'
const OPENAI_MODELS_URL = 'https://api.openai.com/v1/models'
const XAI_MODELS_URL = 'https://api.x.ai/v1/models'
const JEV_MODELS_URL = 'https://api.typesafe.ai/v1/models'
const NON_CHAT_OPENAI_PREFIXES = [
  'text-embedding-',
  'tts-',
  'whisper-',
  'dall-e-',
  'omni-moderation-',
  'text-moderation-',
  'gpt-image-',
  'sora-'
]
const NON_CHAT_OPENAI_FRAGMENTS = ['-transcribe', '-tts', '-realtime', '-audio', '-search-']
const NON_CHAT_XAI_PREFIXES = ['grok-imagine-']

export interface SourceModels {
  codex: string[]
  opencode: string[]
  anthropic: string[]
  gemini: string[]
  openai: string[]
  xai: string[]
  jev: string[]
}

export type DetectionKeys = Partial<Record<ApiKeyProvider, string>>

const isListableModel = (modelId: string): boolean => {
  const bareId = modelId.slice(modelId.lastIndexOf('/') + 1)
  return !INTERNAL_SLUGS.has(bareId) && !bareId.includes('-healthcare')
}

const stringsOnly = (values: unknown[]): string[] =>
  values.filter((value): value is string => typeof value === 'string' && value !== '')

const arrayAt = (body: unknown, key: string): unknown[] => {
  const value = (body as Record<string, unknown> | null)?.[key]
  return Array.isArray(value) ? value : []
}

export const codexCacheSlugs = (cacheJson: string): string[] => {
  const listedModels = arrayAt(JSON.parse(cacheJson), 'models').filter(
    (model) => (model as { visibility?: unknown }).visibility !== 'hide'
  )
  return stringsOnly(listedModels.map((model) => (model as { slug?: unknown }).slug))
}

export const opencodeModelIds = (output: string): string[] =>
  output
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /^[\w.-]+\/\S+$/.test(line))

const dataModelIds = (body: unknown): string[] =>
  stringsOnly(arrayAt(body, 'data').map((model) => (model as { id?: unknown } | null)?.id))

export const anthropicModelIds = dataModelIds

const generatesContent = (model: unknown): boolean => {
  const methods = (model as { supportedGenerationMethods?: unknown }).supportedGenerationMethods
  return Array.isArray(methods) && methods.includes('generateContent')
}

export const geminiModelIds = (body: unknown): string[] => {
  const chatModels = arrayAt(body, 'models').filter(generatesContent)
  const names = stringsOnly(chatModels.map((model) => (model as { name?: unknown }).name))
  return names.map((name) => name.replace(/^models\//, ''))
}

const isOpenaiChatModel = (modelId: string): boolean =>
  !NON_CHAT_OPENAI_PREFIXES.some((prefix) => modelId.startsWith(prefix)) &&
  !NON_CHAT_OPENAI_FRAGMENTS.some((fragment) => modelId.includes(fragment))

export const openaiModelIds = (body: unknown): string[] => dataModelIds(body).filter(isOpenaiChatModel)

const isXaiChatModel = (modelId: string): boolean => !NON_CHAT_XAI_PREFIXES.some((prefix) => modelId.startsWith(prefix))

export const xaiModelIds = (body: unknown): string[] => dataModelIds(body).filter(isXaiChatModel)

export const jevModelIds = (body: unknown): string[] =>
  stringsOnly(arrayAt(body, 'models').map((model) => (model as { name?: unknown } | null)?.name))

const prefixed = (provider: string, modelIds: string[]) => modelIds.map((modelId) => `${provider}/${modelId}`)

export const modelsByAgent = ({ codex, opencode, anthropic, gemini, openai, xai, jev }: SourceModels): DetectedModels => {
  const opencodeQualified = [
    ...prefixed('openai', codex),
    ...prefixed('openai', openai),
    ...prefixed('xai', xai),
    ...prefixed('anthropic', anthropic),
    ...prefixed('google', gemini)
  ]
  const hermesQualified = [...prefixed('openai-codex', codex), ...prefixed('anthropic', anthropic), ...prefixed('gemini', gemini)]
  const byAgent: DetectedModels = {
    'claude-code': anthropic,
    codex,
    opencode: [...new Set([...opencode, ...opencodeQualified])],
    hermes: hermesQualified,
    jev
  }
  const entries = Object.entries(byAgent).map(([agentId, modelIds]) => [agentId, modelIds.filter(isListableModel)])
  return Object.fromEntries(entries)
}

const orNothing = async (source: Promise<string[]>): Promise<string[]> => source.catch(() => [])

const readCodexCache = async (homeDirectory: string) => {
  const cachePath = path.join(homeDirectory, '.codex', 'models_cache.json')
  return codexCacheSlugs(await readFile(cachePath, 'utf8'))
}

const listOpencodeModels = (homeDirectory: string) =>
  new Promise<string[]>((resolve, reject) => {
    const options = { env: { ...process.env, PATH: agentSearchPath(homeDirectory) }, timeout: SOURCE_TIMEOUT_MS }
    execFile('opencode', ['models'], options, (error, stdout) => (error ? reject(error) : resolve(opencodeModelIds(stdout))))
  })

const fetchJson = async (url: string, headers: Record<string, string>): Promise<unknown> => {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS) })
  if (!response.ok) throw new Error(`Model list request failed: ${response.status}`)
  return response.json()
}

const listAnthropicModels = async (apiKey?: string) => {
  if (!apiKey) return []
  const headers = { 'x-api-key': apiKey, 'anthropic-version': ANTHROPIC_API_VERSION }
  return anthropicModelIds(await fetchJson(ANTHROPIC_MODELS_URL, headers))
}

const listGeminiModels = async (apiKey?: string) => {
  if (!apiKey) return []
  return geminiModelIds(await fetchJson(GEMINI_MODELS_URL, { 'x-goog-api-key': apiKey }))
}

const bearer = (apiKey: string) => ({ Authorization: `Bearer ${apiKey}` })

const listOpenaiModels = async (apiKey?: string) => {
  if (!apiKey) return []
  return openaiModelIds(await fetchJson(OPENAI_MODELS_URL, bearer(apiKey)))
}

const listXaiModels = async (apiKey?: string) => {
  if (!apiKey) return []
  return xaiModelIds(await fetchJson(XAI_MODELS_URL, bearer(apiKey)))
}

const listJevModels = async (apiKey?: string) => {
  if (!apiKey) return []
  return jevModelIds(await fetchJson(JEV_MODELS_URL, bearer(apiKey)))
}

export const detectModels = async (homeDirectory: string, keys: DetectionKeys): Promise<ModelDetection> => {
  const [codex, opencode, anthropic, gemini, openai, xai, jev] = await Promise.all([
    orNothing(readCodexCache(homeDirectory)),
    orNothing(listOpencodeModels(homeDirectory)),
    orNothing(listAnthropicModels(keys.anthropic)),
    orNothing(listGeminiModels(keys.gemini)),
    orNothing(listOpenaiModels(keys.openai)),
    orNothing(listXaiModels(keys.xai)),
    orNothing(listJevModels(keys.jev))
  ])
  const models = modelsByAgent({ codex, opencode, anthropic, gemini, openai, xai, jev })
  return { models, fetchedAt: new Date().toISOString() }
}
