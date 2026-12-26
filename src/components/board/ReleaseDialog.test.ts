// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { RELEASE_STEP_IDS, type ReleaseCheck, type ReleaseRun } from '@/shared/release'
import type { SwimLane } from '@/shared/projectTypes'
import { useReleaseStore } from '@/stores/release'
import LaneReleaseButton from './LaneReleaseButton.vue'
import ReleaseDialog from './ReleaseDialog.vue'

const PROJECT_PATH = '/code/app'
const lane = { id: 'in-dev', name: 'In Dev Env', agentPrompt: '', agentFilePath: '' } as SwimLane

const readyCheck: ReleaseCheck = {
  id: 'check-1',
  position: 'new-batch',
  version: '0.13.0',
  tickets: [
    { id: 'a', number: 1, title: 'One', ready: true, hasOpenQuestions: true, pullRequest: { url: 'https://github.com/o/r/pull/9', number: 9, state: 'merged' } },
    { id: 'b', number: 2, title: 'Two', ready: false, reason: 'No pull request found', hasOpenQuestions: false }
  ],
  releasedLaneName: 'Done',
  stepsAlreadyDone: [],
  blockers: []
}

const runAt = (currentStep: number, extra: Partial<ReleaseRun> = {}): ReleaseRun => ({
  ...readyCheck,
  projectPath: PROJECT_PATH,
  status: 'running',
  steps: RELEASE_STEP_IDS.map((id, index) => ({ id, state: index < currentStep ? 'done' : index === currentStep ? 'current' : 'todo' })),
  reached: 'nothing',
  output: ['$ mise run release:minor'],
  ...extra
})
const failedRun = runAt(3, {
  status: 'failed',
  reached: 'tagged',
  steps: RELEASE_STEP_IDS.map((id, index) => ({ id, state: index < 3 ? 'done' : index === 3 ? 'failed' : 'todo' })),
  failure: { title: 'Publish on GitHub failed', detail: '502 Bad Gateway' }
})

const checkRelease = vi.fn<(projectPath: string) => Promise<ReleaseCheck>>()
const runRelease = vi.fn<(projectPath: string, checkId: string) => Promise<void>>()
let reportProgress: (run: ReleaseRun) => void

const openDialog = async () => {
  const wrapper = mount(ReleaseDialog, { props: { lane, projectPath: PROJECT_PATH, laneTicketCount: 2 }, attachTo: document.body })
  await flushPromises()
  return wrapper
}
type Dialog = Awaited<ReturnType<typeof openDialog>>
const buttonNamed = (dialog: Dialog, name: string) => dialog.findAll('button').find((button) => button.text() === name)
const buttonNames = (dialog: Dialog) => dialog.findAll('button').map((button) => button.text())

beforeEach(async () => {
  document.body.innerHTML = ''
  setActivePinia(createPinia())
  checkRelease.mockReset().mockResolvedValue(readyCheck)
  runRelease.mockReset().mockResolvedValue(undefined)
  window.project999 = {
    releaseStatus: async () => ({ available: true, run: null }),
    checkRelease,
    runRelease,
    onReleaseProgress: (callback: (run: ReleaseRun) => void) => {
      reportProgress = callback
      return () => undefined
    }
  } as unknown as typeof window.project999
  await useReleaseStore().load(PROJECT_PATH)
})

describe('ReleaseDialog', () => {
  it('shows version, tickets and steps, focuses Cancel and starts nothing by itself', async () => {
    const dialog = await openDialog()
    expect(dialog.find('.auto-run-title').text()).toBe('Release v0.13.0')
    expect(dialog.text()).toContain('Ships (1)')
    expect(dialog.text()).toContain('⚠ Open questions in the ticket')
    expect(dialog.text()).toContain('Stays in In Dev Env (1)')
    expect(dialog.findAll('.release-steps li')).toHaveLength(6)
    expect(document.activeElement?.textContent).toBe('Cancel')
    expect(runRelease).not.toHaveBeenCalled()
  })

  it('disables Release while a blocker stands and can check again', async () => {
    checkRelease.mockResolvedValueOnce({ ...readyCheck, blockers: [{ title: 'No GitHub token found.', fix: 'Run gh auth login.' }] })
    const dialog = await openDialog()
    expect(dialog.find('.release-note').text()).toContain('Fix 1 thing to release')
    expect(buttonNamed(dialog, 'Release v0.13.0')!.attributes('disabled')).toBeDefined()
    await buttonNamed(dialog, 'Check again')!.trigger('click')
    await flushPromises()
    expect(buttonNamed(dialog, 'Release v0.13.0')!.attributes('disabled')).toBeUndefined()
  })

  it('follows a run from start to released', async () => {
    const dialog = await openDialog()
    runRelease.mockImplementation(async () => reportProgress(runAt(2)))
    await buttonNamed(dialog, 'Release v0.13.0')!.trigger('click')
    await flushPromises()
    expect(dialog.find('.auto-run-title').text()).toBe('Releasing v0.13.0')
    expect(buttonNames(dialog)).toEqual(['Close'])
    reportProgress(runAt(6, { status: 'released', reached: 'moved', releaseUrl: 'https://github.com/o/r/releases/v0.13.0' }))
    await flushPromises()
    expect(dialog.text()).toContain('Moved to Done (1)')
    expect(dialog.find('.release-steps a').attributes('href')).toBe('https://github.com/o/r/releases/v0.13.0')
    expect(buttonNames(dialog)).toEqual(['Done'])
  })

  it('reopens on a stopped run and Run again restarts the same batch', async () => {
    reportProgress(failedRun)
    const dialog = await openDialog()
    expect(checkRelease).not.toHaveBeenCalled()
    expect(dialog.text()).toContain('502 Bad Gateway')
    checkRelease.mockResolvedValue({ ...readyCheck, position: 'resume', stepsAlreadyDone: ['preflight', 'feature-map', 'build'] })
    await buttonNamed(dialog, 'Run again')!.trigger('click')
    await flushPromises()
    expect(runRelease).toHaveBeenCalledExactlyOnceWith(PROJECT_PATH, 'check-1')
  })

  it('starts nothing when closed while Run again is still checking', async () => {
    reportProgress(failedRun)
    const dialog = await openDialog()
    let finishCheck: (check: ReleaseCheck) => void = () => undefined
    checkRelease.mockReturnValue(new Promise((resolve) => (finishCheck = resolve)))
    await buttonNamed(dialog, 'Run again')!.trigger('click')
    dialog.unmount()
    finishCheck(readyCheck)
    await flushPromises()
    expect(runRelease).not.toHaveBeenCalled()
  })

  it('offers no Run again once the tickets have moved', async () => {
    reportProgress(runAt(5, { status: 'failed', reached: 'moved', failure: { title: 'Confirm the result failed' } }))
    const dialog = await openDialog()
    expect(buttonNames(dialog)).toEqual(['Check again', 'Close'])
    expect(dialog.text()).toContain('Look at v0.13.0 on GitHub')
  })

  it('asks again when Run again would ship another batch', async () => {
    reportProgress(failedRun)
    const dialog = await openDialog()
    checkRelease.mockResolvedValue({ ...readyCheck, tickets: readyCheck.tickets.map((ticket) => ({ ...ticket, ready: true })) })
    await buttonNamed(dialog, 'Run again')!.trigger('click')
    await flushPromises()
    expect(runRelease).not.toHaveBeenCalled()
    expect(buttonNames(dialog)).toContain('Release v0.13.0')
  })

  it('offers no release button when a person is needed', async () => {
    const blockers = [{ title: 'main has moved on since v0.13.0 was tagged' }]
    checkRelease.mockResolvedValue({ ...readyCheck, position: 'needs-person', tickets: [], blockers })
    const dialog = await openDialog()
    expect(dialog.find('.auto-run-title').text()).toBe("v0.13.0 can't be resumed")
    expect(buttonNames(dialog)).toEqual(['Check again', 'Close'])
  })

  it('shows why a check failed', async () => {
    checkRelease.mockRejectedValue(new Error("Error invoking remote method 'release:check': Error: Offline Mode"))
    const dialog = await openDialog()
    expect(dialog.find('.release-note').text()).toBe('Offline Mode')
    expect(buttonNamed(dialog, 'Release')!.attributes('disabled')).toBeDefined()
  })
})

describe('LaneReleaseButton', () => {
  it('stays hidden for a project that cannot release', () => {
    expect(mount(LaneReleaseButton, { props: { projectPath: '/other' } }).find('button').exists()).toBe(false)
  })

  it('fills with the run and shows no bar without an unfinished one', async () => {
    const button = mount(LaneReleaseButton, { props: { projectPath: PROJECT_PATH } })
    const bar = () => button.find<HTMLElement>('.lane-release-progress')
    const filledFraction = () => Number(bar().element.style.transform.slice('scaleX('.length, -1))
    expect(bar().exists()).toBe(false)

    reportProgress(runAt(2))
    await flushPromises()
    expect(filledFraction()).toBeCloseTo(5 / 12)
    expect(bar().attributes('aria-hidden')).toBe('true')
    expect(button.text()).toBe('Releasing v0.13.0 · 3 of 6')

    reportProgress(failedRun)
    await flushPromises()
    expect(filledFraction()).toBeCloseTo(7 / 12)

    reportProgress(runAt(6, { status: 'released' }))
    await flushPromises()
    expect(bar().exists()).toBe(false)
  })

  it('keeps clicks and drags from reaching the lane', async () => {
    const onLane = vi.fn()
    const button = mount(LaneReleaseButton, { props: { projectPath: PROJECT_PATH }, attachTo: document.body })
    document.body.addEventListener('dblclick', onLane)
    document.body.addEventListener('pointerdown', onLane)
    await button.trigger('dblclick')
    await button.trigger('pointerdown')
    await button.trigger('click')
    expect(onLane).not.toHaveBeenCalled()
    expect(button.emitted('open')).toHaveLength(1)
  })
})
