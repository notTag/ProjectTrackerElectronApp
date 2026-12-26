import type { PullRequestState } from './github.js'

export const RELEASE_LANE_ID = 'in-dev'
export const RELEASED_LANE_ID = 'in-production'

export type ReleasePosition = 'new-batch' | 'resume' | 'stamp-only' | 'needs-person'
export type ReleaseStepId = 'preflight' | 'feature-map' | 'build' | 'publish' | 'move-tickets' | 'confirm'

export const RELEASE_STEP_IDS: ReleaseStepId[] = [
  'preflight',
  'feature-map',
  'build',
  'publish',
  'move-tickets',
  'confirm'
]

export interface ReleaseTicket {
  id: string
  number: number
  title: string
  pullRequest?: { url: string; number: number; state: PullRequestState }
  mergeCommit?: string
  ready: boolean
  reason?: string
  hasOpenQuestions: boolean
}

export interface ReleaseProblem {
  title: string
  detail?: string
  fix?: string
}

export interface ReleasePlan {
  position: ReleasePosition
  version: string
  tickets: ReleaseTicket[]
  releasedLaneName: string
  stepsAlreadyDone: ReleaseStepId[]
}

export interface ReleaseCheck extends ReleasePlan {
  id: string
  blockers: ReleaseProblem[]
}

export interface ReleaseStepProgress {
  id: ReleaseStepId
  state: 'todo' | 'current' | 'done' | 'failed'
  startedAt?: number
  endedAt?: number
}

export type ReleaseReached = 'nothing' | 'tagged' | 'published' | 'moved'

export interface ReleaseRun extends ReleasePlan {
  projectPath: string
  status: 'running' | 'failed' | 'released'
  steps: ReleaseStepProgress[]
  reached: ReleaseReached
  output: string[]
  failure?: ReleaseProblem
  releaseUrl?: string
}

export interface ReleaseStatus {
  available: boolean
  run: ReleaseRun | null
}

export const shippingTickets = (plan: ReleasePlan) => plan.tickets.filter((ticket) => ticket.ready)
export const stayingTickets = (plan: ReleasePlan) => plan.tickets.filter((ticket) => !ticket.ready)

const countOf = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`

export const releaseStepName = (stepId: ReleaseStepId, plan: ReleasePlan): string => {
  const names: Record<ReleaseStepId, string> = {
    preflight: 'Check the repo and credentials',
    'feature-map': 'Check the feature map',
    build: `Build and tag v${plan.version}`,
    publish: 'Publish on GitHub',
    'move-tickets': `Move tickets to ${plan.releasedLaneName}`,
    confirm: 'Confirm the result'
  }
  return names[stepId]
}

const buildStepDetail = (plan: ReleasePlan) => {
  if (plan.position === 'new-batch') return 'mise run release:minor. Takes the longest'
  const isAlreadyBuilt = plan.stepsAlreadyDone.includes('build')
  return isAlreadyBuilt ? 'Already tagged. Not bumped again' : 'Already tagged. Builds again, not bumped again'
}

export const releaseStepDetail = (stepId: ReleaseStepId, plan: ReleasePlan): string => {
  const ticketCount = countOf(shippingTickets(plan).length, 'ticket')
  const details: Record<ReleaseStepId, string> = {
    preflight: 'Clean, current main. GitHub and Apple keys',
    'feature-map': 'Every ticket has its entry on main',
    build: buildStepDetail(plan),
    publish: 'Becomes the latest release',
    'move-tickets': `${ticketCount}, stamped ${plan.version}`,
    confirm: 'Version, lanes and pull requests'
  }
  return details[stepId]
}

const stepNumber = (stepId: ReleaseStepId) => RELEASE_STEP_IDS.indexOf(stepId) + 1

export const activeReleaseStep = (run: ReleaseRun): ReleaseStepId =>
  run.steps.find((step) => step.state === 'current' || step.state === 'failed')?.id ?? 'preflight'

const stepOfTotal = (run: ReleaseRun) => `${stepNumber(activeReleaseStep(run))} of ${RELEASE_STEP_IDS.length}`

export const laneReleaseLabel = (run: ReleaseRun | null): string => {
  if (run?.status === 'running') return `Releasing v${run.version} · ${stepOfTotal(run)}`
  if (run?.status === 'failed') return `✕ Release stopped · ${stepOfTotal(run)}`
  return 'Release…'
}

export const releaseProgressFraction = (run: ReleaseRun): number => {
  const doneSteps = run.steps.filter((step) => step.state === 'done').length
  const hasStartedStep = run.steps.some((step) => step.state === 'current' || step.state === 'failed')
  const startedStepCredit = hasStartedStep ? 0.5 : 0
  return (doneSteps + startedStepCredit) / RELEASE_STEP_IDS.length
}

export const releaseCheckTitle = ({ position, version }: ReleaseCheck): string => {
  if (position === 'needs-person') return `v${version} can't be resumed`
  return position === 'new-batch' ? `Release v${version}` : `Resume v${version}`
}

const openQuestionsNote = (shipping: ReleaseTicket[]) => {
  const withQuestions = shipping.filter((ticket) => ticket.hasOpenQuestions).length
  if (withQuestions === 0) return ''
  return withQuestions === 1 ? ' 1 has open questions and still ships.' : ` ${withQuestions} have open questions and still ship.`
}

export const releaseCheckSummary = (check: ReleaseCheck): string => {
  if (check.position === 'needs-person') return 'Nothing was changed.'
  const shipping = shippingTickets(check)
  const questions = openQuestionsNote(shipping)
  if (check.position === 'new-batch') {
    const shipVerb = shipping.length === 1 ? 'ships' : 'ship'
    return `${shipping.length} of ${countOf(check.tickets.length, 'ticket')} ${shipVerb}.${questions}`
  }
  const firstStepLeft = RELEASE_STEP_IDS.findIndex((stepId) => !check.stepsAlreadyDone.includes(stepId)) + 1
  const reached =
    check.position === 'stamp-only' ? 'is published, but its tickets have not moved' : 'is tagged but not published'
  const batch = `${countOf(shipping.length, 'ticket')} already in it`
  return `v${check.version} ${reached}. Continues at step ${firstStepLeft} with the ${batch}.${questions}`
}

export const releaseRunTitle = (run: ReleaseRun): string => {
  if (run.status === 'running') return `Releasing v${run.version}`
  if (run.status === 'released') return `v${run.version} is released`
  return `v${run.version} stopped at ${releaseStepName(activeReleaseStep(run), run)}`
}

const failedRunSummary = (run: ReleaseRun): string => {
  const summaries: Record<ReleaseReached, string> = {
    nothing: 'Nothing was built or published. No tickets moved.',
    tagged: `v${run.version} is tagged, but not published. No tickets moved.`,
    published: `v${run.version} is published. No tickets moved.`,
    moved: `v${run.version} is published and its tickets moved.`
  }
  return summaries[run.reached]
}

export const releaseRunSummary = (run: ReleaseRun, laneName: string): string => {
  if (run.status === 'failed') return failedRunSummary(run)
  if (run.status === 'running') {
    return `Step ${stepOfTotal(run)}. Keeps running if you close this. Quitting the app stops it.`
  }
  const moved = `${countOf(shippingTickets(run).length, 'ticket')} moved to ${run.releasedLaneName}.`
  const stayingCount = stayingTickets(run).length
  if (stayingCount === 0) return moved
  return `${moved} ${stayingCount} ${stayingCount === 1 ? 'stays' : 'stay'} in ${laneName}.`
}

export const canRunAgain = (run: ReleaseRun) => run.status === 'failed' && run.reached !== 'moved'

export const runAgainHint = (run: ReleaseRun): string => {
  if (run.reached === 'moved') return `Look at v${run.version} on GitHub to confirm it. Check again looks for the next release.`
  if (run.reached === 'nothing') return 'Run again to start from step 1.'
  return "Run again to resume from this step. The version won't be bumped twice."
}

export const formatElapsed = (milliseconds: number): string => {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = String(totalSeconds % 60).padStart(2, '0')
  return `${minutes}:${seconds}`
}

export const isSameRelease = (previous: ReleasePlan, next: ReleasePlan): boolean => {
  const batchOf = (plan: ReleasePlan) =>
    shippingTickets(plan)
      .map((ticket) => ticket.id)
      .sort()
      .join()
  return previous.version === next.version && batchOf(previous) === batchOf(next)
}
