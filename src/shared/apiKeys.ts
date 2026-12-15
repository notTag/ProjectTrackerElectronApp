export const API_KEY_PROVIDERS = ['anthropic', 'gemini', 'openai', 'xai', 'jev'] as const

export type ApiKeyProvider = (typeof API_KEY_PROVIDERS)[number]

export type ApiKeyStatus =
  | { provider: ApiKeyProvider; source: 'settings'; last4: string }
  | { provider: ApiKeyProvider; source: 'env'; envVariable: string }
  | { provider: ApiKeyProvider; source: null }
