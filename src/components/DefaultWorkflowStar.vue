<script setup lang="ts">
defineProps<{ filled: boolean }>()
</script>

<template>
  <svg
    class="default-workflow-star"
    :class="{ filled }"
    viewBox="0 0 24 24"
    :role="filled ? 'img' : undefined"
    :aria-label="filled ? 'Default' : undefined"
    :aria-hidden="filled ? undefined : 'true'"
  >
    <path d="M12 2.5l2.94 5.96 6.56.95-4.75 4.63 1.12 6.54L12 17.5l-5.87 3.08 1.12-6.54L2.5 9.41l6.56-.95z" />
  </svg>
</template>

<style scoped>
.default-workflow-star {
  width: 1em;
  height: 1em;
  flex: none;
  vertical-align: -0.125em;
  fill: none;
  stroke: var(--color-text-muted);
  stroke-width: 2;
  stroke-linejoin: round;
}

.default-workflow-star.filled {
  fill: var(--color-accent-yellow);
  stroke: var(--color-accent-yellow);
}
</style>
