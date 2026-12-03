import { afterEach, describe, expect, it, vi } from 'vitest'

import { projectTrackerApi } from './projectTrackerApi'

const installBridge = (bridge: object | undefined) => {
  vi.stubGlobal('window', { projectTracker: bridge })
}

describe('projectTrackerApi bridge', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('tells the user to restart when the preload predates a renderer method', () => {
    installBridge({ getProjectState: vi.fn() })

    const cloneOnStaleBridge = () => projectTrackerApi.cloneWorkflow('/repo', 'Copy')

    expect(cloneOnStaleBridge).toThrow('App bridge is out of date (missing "cloneWorkflow") — restart Project Tracker.')
  })

  it('passes arguments through to a method the bridge has', async () => {
    const cloneWorkflow = vi.fn().mockResolvedValue({ name: 'Copy' })
    installBridge({ cloneWorkflow })

    await expect(projectTrackerApi.cloneWorkflow('/repo', 'Copy')).resolves.toEqual({ name: 'Copy' })
    expect(cloneWorkflow).toHaveBeenCalledWith('/repo', 'Copy')
  })

  it('still reports a missing bridge as not installed', () => {
    installBridge(undefined)

    const cloneWithoutBridge = () => projectTrackerApi.cloneWorkflow('/repo', 'Copy')

    expect(cloneWithoutBridge).toThrow('Project Tracker bridge is not installed.')
  })
})
