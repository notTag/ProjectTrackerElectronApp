import { describe, expect, it } from 'vitest'

import {
  anthropicModelIds,
  codexCacheSlugs,
  geminiModelIds,
  jevModelIds,
  modelsByAgent,
  openaiModelIds,
  opencodeModelIds,
  xaiModelIds
} from './modelDetection.js'

const NO_SOURCES = { codex: [], opencode: [], anthropic: [], gemini: [], openai: [], xai: [], jev: [] }

describe('model detection', () => {
  it('reads listed slugs from the codex cache, skipping hidden ones', () => {
    const cache = JSON.stringify({
      fetched_at: '2026-12-13T17:20:53Z',
      models: [
        { slug: 'gpt-6.3-astra', visibility: 'list' },
        { slug: 'gpt-reserve', visibility: 'hide' },
        { slug: 'gpt-6.2-sol' },
        { visibility: 'list' }
      ]
    })
    expect(codexCacheSlugs(cache)).toEqual(['gpt-6.3-astra', 'gpt-6.2-sol'])
    expect(codexCacheSlugs('{}')).toEqual([])
    expect(() => codexCacheSlugs('not json')).toThrow()
  })

  it('reads provider/model lines from `opencode models`', () => {
    const output = 'openai/gpt-6.3-astra\n  opencode/big-pickle  \n\nWarning: something\nopenai/gpt-5.5-fast\n'
    expect(opencodeModelIds(output)).toEqual(['openai/gpt-6.3-astra', 'opencode/big-pickle', 'openai/gpt-5.5-fast'])
  })

  it('reads Anthropic model ids', () => {
    const body = { data: [{ id: 'claude-opus-5-5', type: 'model' }, { id: 'claude-haiku-5-5' }, {}], has_more: false }
    expect(anthropicModelIds(body)).toEqual(['claude-opus-5-5', 'claude-haiku-5-5'])
    expect(anthropicModelIds({ error: { type: 'authentication_error' } })).toEqual([])
  })

  it('keeps only Gemini models that generate content, without the models/ prefix', () => {
    const body = {
      models: [
        { name: 'models/gemini-4-neon', supportedGenerationMethods: ['generateContent', 'countTokens'] },
        { name: 'models/text-embedding-005', supportedGenerationMethods: ['embedContent'] },
        { name: 'models/aqa' }
      ]
    }
    expect(geminiModelIds(body)).toEqual(['gemini-4-neon'])
  })

  it('keeps only OpenAI chat models', () => {
    const modelIds = [
      'gpt-6.3-astra',
      'o5-mini',
      'text-embedding-3-large',
      'tts-1-hd',
      'whisper-1',
      'dall-e-3',
      'omni-moderation-latest',
      'gpt-image-2',
      'sora-2',
      'gpt-4o-transcribe',
      'gpt-4o-mini-tts',
      'gpt-realtime-2',
      'gpt-6-audio-preview',
      'gpt-4o-search-preview'
    ]
    const body = { object: 'list', data: [...modelIds.map((id) => ({ id, object: 'model' })), null] }
    expect(openaiModelIds(body)).toEqual(['gpt-6.3-astra', 'o5-mini'])
    expect(openaiModelIds({ error: { code: 'invalid_api_key' } })).toEqual([])
  })

  it('keeps xAI chat models, dropping image and video ones', () => {
    const body = { data: [{ id: 'grok-5' }, { id: 'grok-5-fast-reasoning' }, { id: 'grok-imagine-image' }, { id: 'grok-imagine-video' }] }
    expect(xaiModelIds(body)).toEqual(['grok-5', 'grok-5-fast-reasoning'])
  })

  it('reads Jev model names, aliases included', () => {
    const body = {
      models: [
        { name: 'jev-latest', description: 'Alias', release_date: '2026-11-01' },
        { name: 'jev-1.14.0', description: 'Pinned', release_date: '2026-11-01' },
        { description: 'nameless' }
      ]
    }
    expect(jevModelIds(body)).toEqual(['jev-latest', 'jev-1.14.0'])
    expect(jevModelIds({ models: 'nope' })).toEqual([])
    expect(jevModelIds(null)).toEqual([])
  })

  it('routes each source to the agents that run it, with provider prefixes where the CLI needs them', () => {
    const detected = modelsByAgent({
      codex: ['gpt-6.3-astra'],
      opencode: ['opencode/big-pickle'],
      anthropic: ['claude-opus-5-5'],
      gemini: ['gemini-4-neon'],
      openai: [],
      xai: [],
      jev: []
    })
    expect(detected['claude-code']).toEqual(['claude-opus-5-5'])
    expect(detected.codex).toEqual(['gpt-6.3-astra'])
    expect(detected.opencode).toEqual([
      'opencode/big-pickle',
      'openai/gpt-6.3-astra',
      'anthropic/claude-opus-5-5',
      'google/gemini-4-neon'
    ])
    expect(detected.hermes).toEqual(['openai-codex/gpt-6.3-astra', 'anthropic/claude-opus-5-5', 'gemini/gemini-4-neon'])
  })

  it('adds OpenAI and xAI API models to opencode once, and Jev models to their own bucket only', () => {
    const detected = modelsByAgent({
      ...NO_SOURCES,
      codex: ['gpt-6.3-astra'],
      opencode: ['openai/gpt-6.3-astra-fast', 'openai/gpt-6.3-astra'],
      openai: ['gpt-6.3-astra', 'gpt-6.3-astra-fast', 'o5-mini'],
      xai: ['grok-5'],
      jev: ['jev-latest']
    })
    expect(detected.opencode).toEqual(['openai/gpt-6.3-astra-fast', 'openai/gpt-6.3-astra', 'openai/o5-mini', 'xai/grok-5'])
    expect(detected.hermes).toEqual(['openai-codex/gpt-6.3-astra'])
    expect(detected.codex).toEqual(['gpt-6.3-astra'])
    expect(detected['claude-code']).toEqual([])
    expect(detected.jev).toEqual(['jev-latest'])
  })

  it('drops internal and non-chat slugs from every agent', () => {
    const detected = modelsByAgent({
      ...NO_SOURCES,
      codex: ['gpt-reserve', 'codex-auto-review', 'gpt-6.3-astra'],
      opencode: ['openai/gpt-6.3-astra-healthcare', 'openai/codex-auto-review', 'openai/gpt-6.3-astra-fast']
    })
    expect(detected.codex).toEqual(['gpt-6.3-astra'])
    expect(detected.opencode).toEqual(['openai/gpt-6.3-astra-fast', 'openai/gpt-6.3-astra'])
    expect(detected.hermes).toEqual(['openai-codex/gpt-6.3-astra'])
  })
})
