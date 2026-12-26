import { describe, expect, it } from 'vitest'

import {
  formatElapsed,
  isSameRelease,
  laneReleaseLabel,
  RELEASE_STEP_IDS,
  releaseCheckSummary,
  releaseCheckTitle,
  releaseProgressFraction,
  releaseRunSummary,
  releaseRunTitle,
  releaseStepDetail,
  type ReleaseCheck,
  type ReleaseRun,
  type ReleaseTicket
} from './release'

const ticket = (number: number, extra: Partial<ReleaseTicket> = {}): ReleaseTicket => ({
  id: `t${number}`,
  number,
  title: `Ticket ${number}`,
  ready: true,
  hasOpenQuestions: false,
  ...extra
})

const check = (extra: Partial<ReleaseCheck> = {}): ReleaseCheck => ({
  id: 'check-1',
  position: 'new-batch',
  version: '0.13.0',
  tickets: [ticket(1), ticket(2, { hasOpenQuestions: true }), ticket(3, { ready: false, reason: 'PR not merged yet' })],
  releasedLaneName: 'Done',
  stepsAlreadyDone: [],
  blockers: [],
  ...extra
})

const run = (extra: Partial<ReleaseRun> = {}): ReleaseRun => ({
  ...check(),
  projectPath: '/app',
  status: 'running',
  steps: RELEASE_STEP_IDS.map((id, index) => ({ id, state: index < 2 ? 'done' : index === 2 ? 'current' : 'todo' })),
  reached: 'nothing',
  output: [],
  ...extra
})

const failedAtPublish = run({
  status: 'failed',
  reached: 'tagged',
  steps: RELEASE_STEP_IDS.map((id, index) => ({ id, state: index < 3 ? 'done' : index === 3 ? 'failed' : 'todo' }))
})

describe('releaseProgressFraction', () => {
  const stepsInStates = (...states: ReleaseRun['steps'][number]['state'][]) =>
    RELEASE_STEP_IDS.map((id, index) => ({ id, state: states[index] ?? 'todo' }))

  it('counts done steps plus half of the current one', () => {
    expect(releaseProgressFraction(run({ steps: stepsInStates('current') }))).toBeCloseTo(1 / 12)
    expect(releaseProgressFraction(run())).toBeCloseTo(5 / 12)
    expect(releaseProgressFraction(run({ steps: stepsInStates('done', 'done') }))).toBeCloseTo(4 / 12)
    expect(releaseProgressFraction(run({ steps: stepsInStates('done', 'done', 'done', 'done', 'done', 'done') }))).toBe(1)
  })

  it('counts steps a resumed run already finished once', () => {
    const resumed = run({ stepsAlreadyDone: ['feature-map', 'build'], steps: stepsInStates('current', 'done', 'done') })
    expect(releaseProgressFraction(resumed)).toBeCloseTo(5 / 12)
  })

  it('stays where it was when the current step fails', () => {
    const publishing = run({ steps: stepsInStates('done', 'done', 'done', 'current') })
    expect(releaseProgressFraction(failedAtPublish)).toBe(releaseProgressFraction(publishing))
  })
})

describe('release wording', () => {
  it('labels the lane action', () => {
    expect(laneReleaseLabel(null)).toBe('Release…')
    expect(laneReleaseLabel(run())).toBe('Releasing v0.13.0 · 3 of 6')
    expect(laneReleaseLabel(failedAtPublish)).toBe('✕ Release stopped · 4 of 6')
    expect(laneReleaseLabel(run({ status: 'released' }))).toBe('Release…')
  })

  it('counts what ships and flags open questions', () => {
    expect(releaseCheckSummary(check())).toBe('2 of 3 tickets ship. 1 has open questions and still ships.')
  })

  it('says where a resume continues', () => {
    const resume = check({ position: 'resume', stepsAlreadyDone: ['preflight', 'feature-map', 'build'], tickets: [ticket(1)] })
    expect(releaseCheckTitle(resume)).toBe('Resume v0.13.0')
    expect(releaseCheckSummary(resume)).toBe('v0.13.0 is tagged but not published. Continues at step 4 with the 1 ticket already in it.')
    expect(releaseStepDetail('build', resume)).toBe('Already tagged. Not bumped again')
  })

  it('says what a stopped run did and did not do', () => {
    expect(releaseRunTitle(failedAtPublish)).toBe('v0.13.0 stopped at Publish on GitHub')
    expect(releaseRunSummary(failedAtPublish, 'In Dev Env')).toBe('v0.13.0 is tagged, but not published. No tickets moved.')
    expect(releaseRunSummary({ ...failedAtPublish, reached: 'nothing' }, 'In Dev Env')).toBe(
      'Nothing was built or published. No tickets moved.'
    )
  })

  it('sums up a finished run', () => {
    expect(releaseRunSummary(run({ status: 'released' }), 'In Dev Env')).toBe('2 tickets moved to Done. 1 stays in In Dev Env.')
  })

  it('formats elapsed time', () => {
    expect(formatElapsed(6_400)).toBe('0:06')
    expect(formatElapsed(588_000)).toBe('9:48')
  })

  it('treats a changed batch or version as another release', () => {
    expect(isSameRelease(run(), check())).toBe(true)
    expect(isSameRelease(run(), check({ version: '0.14.0' }))).toBe(false)
    expect(isSameRelease(run(), check({ tickets: [ticket(1)] }))).toBe(false)
  })
})
