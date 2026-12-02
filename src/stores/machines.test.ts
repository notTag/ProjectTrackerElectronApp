import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { MachineSettings } from '@/shared/projectTypes'
import { useMachinesStore } from '@/stores/machines'
import { api } from '@/stores/projectsApiMock'

vi.mock('@/services/projectTrackerApi', async () => ({
  projectTrackerApi: (await import('@/stores/projectsApiMock')).api
}))

const PROJECT_PATH = '/code/app'
const MACHINE = 'box'
const settingsWithPath = (remotePath?: string): MachineSettings => {
  const remoteRepoPaths: MachineSettings['remoteRepoPaths'] = remotePath ? { [PROJECT_PATH]: { [MACHINE]: remotePath } } : {}
  return { machines: [], sshConfigPath: '', configHosts: [MACHINE], remoteRepoPaths }
}

describe('machines store launch blockers', () => {
  beforeEach(async () => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    api.listMachines.mockResolvedValue(settingsWithPath())
    await useMachinesStore().load()
  })

  it('blocks a remote machine with no saved path for the project', () => {
    expect(useMachinesStore().launchBlocker(PROJECT_PATH, MACHINE)).toBe('Set the remote repo path for box.')
  })

  it('blocks while a path saves and after it fails, and clears once one saves', async () => {
    const machines = useMachinesStore()
    let finishSave: (value: MachineSettings) => void = () => undefined
    api.setRemoteRepoPath.mockReturnValueOnce(new Promise((resolve) => (finishSave = resolve)))
    const pendingSave = machines.rememberRemotePath(PROJECT_PATH, MACHINE, '~/repo')
    expect(machines.launchBlocker(PROJECT_PATH, MACHINE)).toBe('Saving the remote repo path…')
    finishSave(settingsWithPath('~/repo'))
    await pendingSave
    expect(machines.launchBlocker(PROJECT_PATH, MACHINE)).toBeNull()

    api.setRemoteRepoPath.mockRejectedValueOnce(new Error('Invalid remote repo path.'))
    await machines.rememberRemotePath(PROJECT_PATH, MACHINE, 'relative/repo')
    expect(machines.launchBlocker(PROJECT_PATH, MACHINE)).toBe('Invalid remote repo path.')

    await machines.rememberRemotePath(PROJECT_PATH, MACHINE, '~/repo')
    expect(machines.launchBlocker(PROJECT_PATH, MACHINE)).toBeNull()
  })
})
