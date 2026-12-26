<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ipcErrorMessage } from '@/shared/ipcError'
import {
  RELEASE_STEP_IDS,
  activeReleaseStep,
  canRunAgain,
  formatElapsed,
  isSameRelease,
  releaseCheckSummary,
  releaseCheckTitle,
  releaseRunSummary,
  releaseRunTitle,
  releaseStepDetail,
  releaseStepName,
  runAgainHint,
  shippingTickets,
  stayingTickets,
  type ReleaseCheck,
  type ReleaseProblem,
  type ReleaseStepProgress
} from '@/shared/release'
import type { SwimLane } from '@/shared/projectTypes'
import { useReleaseStore } from '@/stores/release'

const props = defineProps<{ lane: SwimLane; projectPath: string; laneTicketCount: number }>()
const emit = defineEmits<{ close: [] }>()

const CLOCK_TICK_MS = 1000
const STEP_MARKS = { todo: '', current: '●', done: '✓', failed: '✕' }
const STEP_STATE_LABELS = { todo: 'To do', current: 'In progress', done: 'Done', failed: 'Failed' }

const releases = useReleaseStore()
const savedRun = computed(() => releases.runOf(props.projectPath))
const showsRun = ref(savedRun.value?.status === 'running' || savedRun.value?.status === 'failed')
const run = computed(() => (showsRun.value ? savedRun.value : null))
const check = ref<ReleaseCheck | null>(null)
const plan = computed(() => run.value ?? check.value)
const isBusy = ref(false)
const callError = ref('')

const needsPerson = computed(() => !run.value && check.value?.position === 'needs-person')
const isConfirming = computed(() => !run.value && check.value !== null && !needsPerson.value)
const isReleased = computed(() => run.value?.status === 'released')
const hasFailed = computed(() => run.value?.status === 'failed')

const problems = computed((): ReleaseProblem[] => {
  if (callError.value) return [{ title: callError.value }]
  if (run.value) return run.value.failure ? [run.value.failure] : []
  return check.value?.blockers ?? []
})
const problemsHeading = computed(() => {
  const isBlocked = isConfirming.value && !callError.value && problems.value.length > 0
  if (!isBlocked) return ''
  return problems.value.length === 1 ? 'Fix 1 thing to release' : `Fix ${problems.value.length} things to release`
})

const title = computed(() => {
  if (run.value) return releaseRunTitle(run.value)
  return check.value ? releaseCheckTitle(check.value) : 'Release'
})
const summary = computed(() => {
  if (run.value) return releaseRunSummary(run.value, props.lane.name)
  if (check.value) return releaseCheckSummary(check.value)
  if (callError.value) return 'The check did not finish. Nothing was changed.'
  const ticketNoun = props.laneTicketCount === 1 ? 'ticket and its pull request' : 'tickets and their pull requests'
  return `Checking ${props.laneTicketCount} ${ticketNoun} on GitHub…`
})

const shippingLabel = computed(() => {
  if (!run.value) return 'Ships'
  if (run.value.status === 'running') return 'Shipping'
  return run.value.reached === 'moved' ? `Moved to ${run.value.releasedLaneName}` : 'Waiting to ship'
})
const ticketGroups = computed(() => {
  if (!plan.value) return []
  const showsStaying = !run.value || isReleased.value
  const stayingLabel = isReleased.value ? `Still in ${props.lane.name}` : `Stays in ${props.lane.name}`
  const groups = [
    { label: shippingLabel.value, tickets: shippingTickets(plan.value) },
    { label: stayingLabel, tickets: showsStaying ? stayingTickets(plan.value) : [] }
  ]
  return groups.filter((group) => group.tickets.length > 0)
})

const now = ref(Date.now())
const elapsedOf = ({ startedAt, endedAt }: ReleaseStepProgress) =>
  startedAt ? formatElapsed((endedAt ?? now.value) - startedAt) : ''

const steps = computed(() => {
  const currentPlan = plan.value
  if (!currentPlan) return []
  return RELEASE_STEP_IDS.map((stepId, index) => {
    const isDoneBefore = currentPlan.stepsAlreadyDone.includes(stepId)
    const plannedStep: ReleaseStepProgress = { id: stepId, state: isDoneBefore ? 'done' : 'todo' }
    const progress = run.value?.steps.find((step) => step.id === stepId) ?? plannedStep
    return {
      id: stepId,
      state: progress.state,
      mark: STEP_MARKS[progress.state] || String(index + 1),
      name: releaseStepName(stepId, currentPlan),
      detail: releaseStepDetail(stepId, currentPlan),
      elapsed: elapsedOf(progress),
      releaseUrl: stepId === 'publish' && isReleased.value ? run.value?.releaseUrl : undefined
    }
  })
})
const announcement = computed(() => {
  if (!run.value) return ''
  if (run.value.status !== 'running') return title.value
  const stepName = releaseStepName(activeReleaseStep(run.value), run.value)
  return `In progress: ${stepName}`
})

const runCheck = async () => {
  showsRun.value = false
  check.value = null
  callError.value = ''
  isBusy.value = true
  try {
    check.value = await releases.check(props.projectPath)
  } catch (error) {
    callError.value = ipcErrorMessage(error)
  } finally {
    isBusy.value = false
  }
}

const startRelease = async () => {
  if (!check.value) return
  callError.value = ''
  isBusy.value = true
  try {
    await releases.start(props.projectPath, check.value.id)
    showsRun.value = true
  } catch (error) {
    callError.value = ipcErrorMessage(error)
  } finally {
    isBusy.value = false
  }
}

let isClosed = false
const runAgain = async () => {
  const stoppedRun = run.value
  await runCheck()
  const nextCheck = check.value
  if (isClosed || !stoppedRun || !nextCheck || nextCheck.blockers.length > 0) return
  if (isSameRelease(stoppedRun, nextCheck)) await startRelease()
}

const canCheckAgain = computed(() => {
  if (run.value) return hasFailed.value && !canRunAgain(run.value)
  return !isBusy.value && problems.value.length > 0
})
const dismissLabel = computed(() => {
  if (isReleased.value) return 'Done'
  return run.value || needsPerson.value ? 'Close' : 'Cancel'
})
const showsReleaseButton = computed(() => !run.value && !needsPerson.value)
const canRelease = computed(() => isConfirming.value && !isBusy.value && problems.value.length === 0)

const dismissButton = ref<HTMLButtonElement | null>(null)
const outputElement = ref<HTMLElement | null>(null)

const showTitleWhenTruncated = (event: MouseEvent, fullTitle: string) => {
  const element = event.currentTarget as HTMLElement
  const isTruncated = element.scrollWidth > element.clientWidth
  if (isTruncated) element.title = fullTitle
  else element.removeAttribute('title')
}

const scrollOutputToEnd = () => {
  const element = outputElement.value
  if (element) element.scrollTop = element.scrollHeight
}

watch(
  () => run.value?.output,
  async () => {
    const element = outputElement.value
    const distanceFromEnd = element ? element.scrollHeight - element.scrollTop - element.clientHeight : 0
    const isFollowing = distanceFromEnd < 4
    await nextTick()
    if (isFollowing) scrollOutputToEnd()
  }
)

let clock: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  clock = setInterval(() => (now.value = Date.now()), CLOCK_TICK_MS)
  dismissButton.value?.focus()
  scrollOutputToEnd()
  if (!showsRun.value) void runCheck()
})
onBeforeUnmount(() => {
  isClosed = true
  clearInterval(clock)
})
</script>

<template>
  <div class="modal-backdrop" @click.self="emit('close')">
    <section
      class="modal auto-run-modal release-dialog"
      :class="{ 'is-two-column': plan && !needsPerson }"
      role="dialog"
      aria-modal="true"
      aria-labelledby="release-title"
      aria-describedby="release-summary"
    >
      <p class="eyebrow">Release · {{ lane.name }}</p>
      <p id="release-title" class="auto-run-title">{{ title }}</p>
      <p id="release-summary" class="release-summary">{{ summary }}</p>
      <p class="release-announcement" aria-live="polite">{{ announcement }}</p>

      <div v-if="problems.length" id="release-problems" class="release-note" role="alert">
        <p v-if="problemsHeading"><strong>{{ problemsHeading }}</strong></p>
        <template v-for="problem in problems" :key="problem.title">
          <p><component :is="problemsHeading ? 'span' : 'strong'">{{ problem.title }}</component></p>
          <code v-if="problem.detail">{{ problem.detail }}</code>
          <p v-if="problem.fix">{{ problem.fix }}</p>
        </template>
        <p v-if="run && hasFailed && !callError">{{ runAgainHint(run) }}</p>
      </div>

      <div v-if="plan && !needsPerson" class="auto-run-columns">
        <section class="auto-run-column">
          <p class="eyebrow">Tickets</p>
          <template v-for="group in ticketGroups" :key="group.label">
            <p class="release-group">{{ group.label }} ({{ group.tickets.length }})</p>
            <ul class="release-tickets" tabindex="0" :aria-label="group.label">
              <li v-for="ticket in group.tickets" :key="ticket.id">
                <span class="number">#{{ ticket.number }}</span>
                <span class="title" @mouseenter="showTitleWhenTruncated($event, ticket.title)">{{ ticket.title }}</span>
                <a
                  v-if="ticket.pullRequest"
                  class="pull-request-pill"
                  :data-state="ticket.pullRequest.state"
                  :href="ticket.pullRequest.url"
                  target="_blank"
                  rel="noreferrer"
                >#{{ ticket.pullRequest.number }} {{ ticket.pullRequest.state }}</a>
                <span v-else class="pull-request-pill" data-state="none">No PR</span>
                <span v-if="ticket.reason" class="reason">{{ ticket.reason }}</span>
                <span v-else-if="ticket.hasOpenQuestions" class="reason">⚠ Open questions in the ticket</span>
              </li>
            </ul>
          </template>
          <p v-if="ticketGroups.length === 0" class="field-hint">No tickets in this lane.</p>
        </section>
        <section class="auto-run-column">
          <p class="eyebrow">Steps</p>
          <ol class="release-steps">
            <li
              v-for="step in steps"
              :key="step.id"
              :class="`is-${step.state}`"
              :aria-current="step.state === 'current' ? 'step' : undefined"
            >
              <span class="mark" role="img" :aria-label="STEP_STATE_LABELS[step.state]">{{ step.mark }}</span>
              <span class="name">{{ step.name }}</span>
              <span class="time">{{ step.elapsed }}</span>
              <span class="detail">
                <a v-if="step.releaseUrl" :href="step.releaseUrl" target="_blank" rel="noreferrer">Open v{{ plan.version }} on GitHub</a>
                <template v-else>{{ step.detail }}</template>
              </span>
            </li>
          </ol>
        </section>
      </div>

      <pre
        v-if="run && !isReleased"
        ref="outputElement"
        class="machine-test-console release-output"
        tabindex="0"
        aria-label="Release output"
      >{{ run.output.join('\n') }}</pre>

      <p v-if="isConfirming" class="field-hint">Publishes to everyone on GitHub. This can't be cleanly undone.</p>

      <div class="modal-actions">
        <button v-if="canCheckAgain" class="secondary" @click="runCheck">Check again</button>
        <button ref="dismissButton" :class="{ secondary: !isReleased }" @click="emit('close')">{{ dismissLabel }}</button>
        <button v-if="run && canRunAgain(run)" @click="runAgain">Run again</button>
        <button
          v-if="showsReleaseButton"
          :disabled="!canRelease"
          :aria-describedby="problems.length ? 'release-problems' : undefined"
          @click="startRelease"
        >
          {{ title }}
        </button>
      </div>
    </section>
  </div>
</template>
