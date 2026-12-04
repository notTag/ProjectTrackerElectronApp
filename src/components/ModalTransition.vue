<script setup lang="ts">
import { growModalFromClickOrigin } from '@/modalOrigin'
</script>

<template>
  <Transition name="modal" @enter="growModalFromClickOrigin">
    <slot />
  </Transition>
</template>
