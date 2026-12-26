import { afterEach, describe, expect, it, vi } from 'vitest'

import { project999Api } from './project999Api'

const installBridge = (bridge: object | undefined) => {
  vi.stubGlobal('window', { project999: bridge })
}

describe('project999Api bridge', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('tells the user to restart when the preload predates a renderer method', () => {
    installBridge({ getProjectState: vi.fn() })

    const cloneOnStaleBridge = () => project999Api.cloneWorkflow('/repo', 'Copy')

    expect(cloneOnStaleBridge).toThrow('App bridge is out of date (missing "cloneWorkflow") — restart Project999.')
  })

  it('passes arguments through to a method the bridge has', async () => {
    const cloneWorkflow = vi.fn().mockResolvedValue({ name: 'Copy' })
    installBridge({ cloneWorkflow })

    await expect(project999Api.cloneWorkflow('/repo', 'Copy')).resolves.toEqual({ name: 'Copy' })
    expect(cloneWorkflow).toHaveBeenCalledWith('/repo', 'Copy')
  })

  it('still reports a missing bridge as not installed', () => {
    installBridge(undefined)

    const cloneWithoutBridge = () => project999Api.cloneWorkflow('/repo', 'Copy')

    expect(cloneWithoutBridge).toThrow('Project999 bridge is not installed.')
  })
})
