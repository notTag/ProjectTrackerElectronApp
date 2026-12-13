import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { API_KEYS_FILE_NAME, createApiKeyStore, type KeyCipher } from './apiKeys.js'

const reversingCipher = (available = true): KeyCipher => ({
  isEncryptionAvailable: () => available,
  encryptString: (plainText) => Buffer.from([...plainText].reverse().join('')),
  decryptString: (cipherText) => [...cipherText.toString()].reverse().join('')
})

const FAKE_KEY = 'test-key-not-real-wxyz'

describe('API key store', () => {
  let userDataPath: string

  beforeEach(() => {
    userDataPath = mkdtempSync(path.join(os.tmpdir(), 'api-keys-'))
  })

  afterEach(() => rmSync(userDataPath, { recursive: true, force: true }))

  it('prefers the saved key, then the environment, then nothing', () => {
    const environment = { ANTHROPIC_API_KEY: 'env-anthropic' }
    const store = createApiKeyStore(userDataPath, reversingCipher(), environment)
    expect(store.resolve('gemini')).toBeUndefined()
    expect(store.resolve('anthropic')).toBe('env-anthropic')

    store.set('anthropic', `  ${FAKE_KEY}  `)
    expect(store.resolve('anthropic')).toBe(FAKE_KEY)

    store.clear('anthropic')
    expect(store.resolve('anthropic')).toBe('env-anthropic')
  })

  it('reports where each key comes from without ever returning it whole', () => {
    const store = createApiKeyStore(userDataPath, reversingCipher(), { GEMINI_API_KEY: 'env-gemini' })
    store.set('anthropic', FAKE_KEY)
    const statuses = store.statuses()
    expect(statuses).toEqual([
      { provider: 'anthropic', source: 'settings', last4: 'wxyz' },
      { provider: 'gemini', source: 'env', envVariable: 'GEMINI_API_KEY' }
    ])
    expect(JSON.stringify(statuses)).not.toContain(FAKE_KEY)
    expect(createApiKeyStore(userDataPath, reversingCipher(), {}).statuses()[1]).toEqual({ provider: 'gemini', source: null })
  })

  it('stores only ciphertext on disk', () => {
    createApiKeyStore(userDataPath, reversingCipher(), {}).set('gemini', FAKE_KEY)
    const fileContents = readFileSync(path.join(userDataPath, API_KEYS_FILE_NAME), 'utf8')
    expect(fileContents).not.toContain(FAKE_KEY)
  })

  it('refuses to save without secure storage, and never falls back to plain text', () => {
    const store = createApiKeyStore(userDataPath, reversingCipher(false), {})
    expect(() => store.set('anthropic', FAKE_KEY)).toThrow(/Secure storage is unavailable/)
    expect(store.resolve('anthropic')).toBeUndefined()
  })

  it('masks a short key completely', () => {
    const store = createApiKeyStore(userDataPath, reversingCipher(), {})
    store.set('anthropic', 'ab12')
    expect(store.statuses()[0]).toEqual({ provider: 'anthropic', source: 'settings', last4: '' })
  })

  it('recovers from a corrupt key file so keys can still be saved and cleared', () => {
    writeFileSync(path.join(userDataPath, API_KEYS_FILE_NAME), '{"anthropic":"abc')
    const store = createApiKeyStore(userDataPath, reversingCipher(), {})
    expect(store.resolve('anthropic')).toBeUndefined()
    store.set('gemini', FAKE_KEY)
    expect(store.resolve('gemini')).toBe(FAKE_KEY)
    store.clear('gemini')
    expect(store.resolve('gemini')).toBeUndefined()
  })

  it('rejects an empty key', () => {
    const store = createApiKeyStore(userDataPath, reversingCipher(), {})
    expect(() => store.set('anthropic', '   ')).toThrow(/Enter a key/)
  })
})
