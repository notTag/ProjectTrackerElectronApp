<script setup lang="ts">
import type { ApiKeyProvider } from '@/shared/apiKeys'

const SIMPLE_ICONS_ANTHROPIC =
  'M17.3041 3.541h-3.6718l6.696 16.918H24Zm-10.6082 0L0 20.459h3.7442l1.3693-3.5527h7.0052l1.3693 3.5528h3.7442L10.5363 3.5409Zm-.3712 10.2232 2.2914-5.9456 2.2914 5.9456Z'
const SIMPLE_ICONS_GOOGLE_GEMINI =
  'M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96 2.19.93 3.81 2.55t2.55 3.81'
const LETTER_O = 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4a5 5 0 1 1 0 10 5 5 0 0 1 0-10Z'
const LETTER_X = 'M3.5 3h4.6L20.5 21h-4.6ZM15.9 3h4.6L8.1 21H3.5Z'
const LETTER_J = 'M14 3h4v12a6 6 0 0 1-12 0v-1h4v1a2 2 0 0 0 4 0Z'

const PROVIDER_PATHS: Record<ApiKeyProvider, string> = {
  anthropic: SIMPLE_ICONS_ANTHROPIC,
  gemini: SIMPLE_ICONS_GOOGLE_GEMINI,
  openai: LETTER_O,
  xai: LETTER_X,
  jev: LETTER_J
}

withDefaults(defineProps<{ provider: ApiKeyProvider; size?: number | string }>(), { size: 16 })
</script>

<template>
  <svg :width="size" :height="size" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
    <path :d="PROVIDER_PATHS[provider]" />
  </svg>
</template>
