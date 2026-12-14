import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { API_KEY_PROVIDERS, type ApiKeyProvider, type ApiKeyStatus } from '../src/shared/apiKeys.js'

export const API_KEYS_FILE_NAME = 'api-keys.json'

const ENV_VARIABLES: Record<ApiKeyProvider, string> = {
  anthropic: 'ANTHROPIC_API_KEY',
  gemini: 'GEMINI_API_KEY',
  openai: 'OPENAI_API_KEY',
  xai: 'XAI_API_KEY',
  jev: 'TYPESAFE_API_KEY'
}

export interface KeyCipher {
  isEncryptionAvailable: () => boolean
  encryptString: (plainText: string) => Buffer
  decryptString: (cipherText: Buffer) => string
}

type StoredKeys = Partial<Record<ApiKeyProvider, string>>

export const isApiKeyProvider = (value: unknown): value is ApiKeyProvider =>
  API_KEY_PROVIDERS.includes(value as ApiKeyProvider)

const MIN_KEY_LENGTH_TO_REVEAL_LAST_FOUR = 12

const lastFourOf = (key: string) => (key.length >= MIN_KEY_LENGTH_TO_REVEAL_LAST_FOUR ? key.slice(-4) : '')

const parseStoredKeys = (fileText: string): StoredKeys => {
  try {
    return JSON.parse(fileText)
  } catch {
    return {}
  }
}

export const createApiKeyStore = (userDataPath: string, cipher: KeyCipher, environment: NodeJS.ProcessEnv = process.env) => {
  const filePath = path.join(userDataPath, API_KEYS_FILE_NAME)
  const partialWritePath = `${filePath}.partial`

  const readStored = (): StoredKeys => (existsSync(filePath) ? parseStoredKeys(readFileSync(filePath, 'utf8')) : {})

  const writeStored = (stored: StoredKeys) => {
    writeFileSync(partialWritePath, JSON.stringify(stored), { mode: 0o600 })
    renameSync(partialWritePath, filePath)
  }

  const decryptSaved = (provider: ApiKeyProvider): string | undefined => {
    const cipherText = readStored()[provider]
    if (!cipherText || !cipher.isEncryptionAvailable()) return undefined
    return cipher.decryptString(Buffer.from(cipherText, 'base64'))
  }

  const savedKey = (provider: ApiKeyProvider): string | undefined => {
    try {
      return decryptSaved(provider)
    } catch {
      return undefined
    }
  }

  const environmentKey = (provider: ApiKeyProvider): string | undefined => environment[ENV_VARIABLES[provider]] || undefined

  const resolve = (provider: ApiKeyProvider): string | undefined => savedKey(provider) ?? environmentKey(provider)

  const statusOf = (provider: ApiKeyProvider): ApiKeyStatus => {
    const fromSettings = savedKey(provider)
    if (fromSettings) return { provider, source: 'settings', last4: lastFourOf(fromSettings) }
    const fromEnvironment = environmentKey(provider)
    if (fromEnvironment) return { provider, source: 'env', envVariable: ENV_VARIABLES[provider] }
    return { provider, source: null }
  }

  const set = (provider: ApiKeyProvider, key: string) => {
    const trimmedKey = key.trim()
    if (!trimmedKey) throw new Error('Enter a key to save.')
    if (!cipher.isEncryptionAvailable()) throw new Error('Secure storage is unavailable on this machine, so the key was not saved.')
    const cipherText = cipher.encryptString(trimmedKey).toString('base64')
    writeStored({ ...readStored(), [provider]: cipherText })
  }

  const clear = (provider: ApiKeyProvider) => {
    const { [provider]: _cleared, ...remaining } = readStored()
    writeStored(remaining)
  }

  const statuses = () => API_KEY_PROVIDERS.map(statusOf)

  return { resolve, statuses, set, clear }
}
