<script setup lang="ts">
import { computed } from 'vue'
import { attachmentExtensionOf, attachmentKindOf, attachmentNameOf } from '@/shared/attachments'

const props = defineProps<{ src: string; fileName: string }>()

const kind = computed(() => attachmentKindOf(props.fileName) ?? 'image')
const displayName = computed(() => attachmentNameOf(props.fileName))
const firstFrameSrc = computed(() => `${props.src}#t=0.1`)
</script>

<template>
  <img v-if="kind === 'image'" :src="src" :alt="displayName" loading="lazy" decoding="async" />
  <video v-else-if="kind === 'video'" :src="firstFrameSrc" muted preload="metadata" :aria-label="displayName" />
  <span v-else class="attachment-tile">
    <span class="attachment-badge">{{ attachmentExtensionOf(fileName) }}</span>
    <span class="attachment-name">{{ displayName }}</span>
  </span>
</template>
