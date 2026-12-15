<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'

import { projectTrackerApi } from '@/services/projectTrackerApi'
import { API_KEY_PROVIDERS, type ApiKeyProvider, type ApiKeyStatus } from '@/shared/apiKeys'
import { ipcErrorMessage } from '@/shared/ipcError'
import { useModelsStore } from '@/stores/models'

import ProviderIcon from './icons/ProviderIcon.vue'

const PROVIDER_LABELS: Record<ApiKeyProvider, string> = {
  anthropic: 'Anthropic',
  gemini: 'Google (Gemini)',
  openai: 'OpenAI',
  xai: 'xAI (Grok)',
  jev: 'Jev (TypeSafe)'
}

const emptyDrafts = () => Object.fromEntries(API_KEY_PROVIDERS.map((provider) => [provider, ''])) as Record<ApiKeyProvider, string>

const models = useModelsStore()
const statuses = ref<ApiKeyStatus[]>([])
const drafts = reactive(emptyDrafts())
const actionError = ref<string | null>(null)

const statusText = (provider: ApiKeyProvider) => {
  const status = statuses.value.find((entry) => entry.provider === provider)
  if (status?.source === 'settings') return `Saved · ••••${status.last4}`
  if (status?.source === 'env') return `Using ${status.envVariable} from environment`
  return 'Not set'
}

const isSaved = (provider: ApiKeyProvider) =>
  statuses.value.some((entry) => entry.provider === provider && entry.source === 'settings')

const runAction = async (action: () => Promise<ApiKeyStatus[]>) => {
  actionError.value = null
  try {
    statuses.value = await action()
    return true
  } catch (error) {
    actionError.value = ipcErrorMessage(error)
    return false
  }
}

const saveKey = async (provider: ApiKeyProvider) => {
  const saved = await runAction(() => projectTrackerApi.setApiKey(provider, drafts[provider]))
  if (!saved) return
  drafts[provider] = ''
  await models.refresh()
}

const clearKey = async (provider: ApiKeyProvider) => {
  const cleared = await runAction(() => projectTrackerApi.clearApiKey(provider))
  if (cleared) await models.refresh()
}

onMounted(() => runAction(() => projectTrackerApi.apiKeyStatuses()))
</script>

<template>
  <section class="api-keys-settings" aria-label="API Keys">
    <p class="field-hint">
      Used only to list each provider's models. Stored encrypted in this machine's keychain, never in the database.
    </p>

    <form
      v-for="provider in API_KEY_PROVIDERS"
      :key="provider"
      class="api-key-row"
      @submit.prevent="saveKey(provider)"
    >
      <label>
        <span class="provider-name">
          <ProviderIcon :provider="provider" />
          {{ PROVIDER_LABELS[provider] }}
        </span>
        <input
          v-model="drafts[provider]"
          type="password"
          autocomplete="off"
          spellcheck="false"
          placeholder="Paste a key"
        />
      </label>
      <button type="submit" class="secondary" :disabled="!drafts[provider].trim()">Save</button>
      <button type="button" class="secondary" :disabled="!isSaved(provider)" @click="clearKey(provider)">Clear</button>
      <span class="field-hint api-key-status">{{ statusText(provider) }}</span>
    </form>

    <h3>Models</h3>
    <div class="machine-test-row">
      <button type="button" class="secondary" :disabled="models.loading" @click="models.refresh()">Refresh models</button>
      <span v-if="models.fetchedAt" class="field-hint">Last checked {{ new Date(models.fetchedAt).toLocaleString() }}</span>
    </div>

    <p v-if="actionError" class="field-hint field-error" role="alert">{{ actionError }}</p>
  </section>
</template>

<style scoped>
.api-key-row {
  display: grid;
  grid-template-columns: 1fr auto auto;
  gap: 4px 8px;
  align-items: end;
  margin-bottom: 12px;
}

.api-key-row label {
  display: grid;
  gap: 4px;
}

.provider-name {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.api-key-status {
  grid-column: 1 / -1;
}
</style>
