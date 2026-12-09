<script setup lang="ts">
import { computed, onMounted } from 'vue'

import { FORCE_LOCAL_MACHINE, LOCAL_MACHINE } from '@/shared/projectTypes'
import { useMachinesStore } from '@/stores/machines'

const props = withDefaults(defineProps<{ modelValue: string; inheritLabel?: string; localLabel?: string }>(), {
  inheritLabel: undefined,
  localLabel: 'Local'
})
const emit = defineEmits<{ 'update:modelValue': [machineRef: string] }>()

const machines = useMachinesStore()
onMounted(() => void machines.loadOnce().catch(() => undefined))

const inherits = computed(() => props.inheritLabel !== undefined)
const localValue = computed(() => (inherits.value ? FORCE_LOCAL_MACHINE : LOCAL_MACHINE))
const listedValues = computed(() => [LOCAL_MACHINE, FORCE_LOCAL_MACHINE, ...machines.remoteOptions.map((option) => option.ref)])
const isMissing = computed(() => machines.loaded && !listedValues.value.includes(props.modelValue))

const pick = (event: Event) => emit('update:modelValue', (event.target as HTMLSelectElement).value)
</script>

<template>
  <select :value="modelValue" @change="pick">
    <option v-if="inherits" :value="LOCAL_MACHINE">{{ inheritLabel }}</option>
    <option :value="localValue">{{ localLabel }}</option>
    <option v-for="option in machines.remoteOptions" :key="option.ref" :value="option.ref">{{ option.label }}</option>
    <option v-if="isMissing" :value="modelValue">{{ machines.labelOf(modelValue) }}</option>
  </select>
</template>
