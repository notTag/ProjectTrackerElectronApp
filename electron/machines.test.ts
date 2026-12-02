import os from 'node:os'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { createSeedState, type MachineSettings, type ProjectTrackerState } from '../src/shared/projectTypes.js'
import { readMachineSettings, remotePathsFromLanes, resolveMachine, resolveRemoteRun, type SettingsStore } from './machines.js'
import { SETTING_REMOTE_REPO_PATHS } from './storage/schema.js'

const settingsWith = (overrides: Partial<MachineSettings>): MachineSettings => ({
  machines: [],
  sshConfigPath: '',
  configHosts: [],
  remoteRepoPaths: {},
  ...overrides
})

describe('resolveMachine', () => {
  it('builds a saved machine into port, key and user@host, never a -F', () => {
    const settings = settingsWith({
      sshConfigPath: '/etc/team_ssh_config',
      machines: [{ id: 'm1', name: 'Hetzner', host: '203.0.113.7', user: 'deploy', port: 2222, keyPath: '~/.ssh/id ed' }]
    })
    expect(resolveMachine('saved:m1', settings)).toEqual({
      label: 'Hetzner',
      sshArgs: ['-p', '2222', '-i', path.join(os.homedir(), '.ssh/id ed'), '-o', 'IdentitiesOnly=yes', 'deploy@203.0.113.7']
    })
  })

  it('leaves optional fields to ssh defaults', () => {
    const settings = settingsWith({ machines: [{ id: 'm1', name: 'Box', host: 'box.example.com' }] })
    expect(resolveMachine('saved:m1', settings).sshArgs).toEqual(['box.example.com'])
  })

  it('runs a config alias with -F only when a config file is set', () => {
    expect(resolveMachine('box', settingsWith({ configHosts: ['box'] }))).toEqual({ label: 'box', sshArgs: ['box'] })
    const withConfig = settingsWith({ configHosts: ['box'], sshConfigPath: '~/work/ssh config' })
    expect(resolveMachine('box', withConfig).sshArgs).toEqual(['-F', path.join(os.homedir(), 'work/ssh config'), 'box'])
  })

  it.each(['saved:gone', 'not-listed', '-oProxyCommand=x', '', 'local', 7])('refuses %j rather than run anywhere else', (machineRef) => {
    const settings = settingsWith({ configHosts: ['box', '-oProxyCommand=x'], machines: [{ id: 'm1', name: 'Box', host: 'b' }] })
    expect(() => resolveMachine(machineRef, settings)).toThrow('Unknown machine')
  })

  it('asks for a remote repo path by machine name when none is given', () => {
    const settings = settingsWith({ machines: [{ id: 'm1', name: 'Hetzner', host: 'b' }] })
    expect(() => resolveRemoteRun('saved:m1', '  ', settings)).toThrow('Set the remote repo path for Hetzner.')
    expect(resolveRemoteRun('saved:m1', ' ~/repo ', settings).path).toBe('~/repo')
  })
})

describe('remote repo paths carried over from #167 lanes', () => {
  const stateWithLanePaths = (): ProjectTrackerState => {
    const lane = (id: string, autoRunRemotePaths?: Record<string, string>) => ({
      id,
      name: id,
      agentPrompt: '',
      agentFilePath: '',
      autoRunRemotePaths
    })
    return {
      ...createSeedState(),
      boards: {
        '/code/app': {
          lanes: [lane('dev', { box: '~/first', other: '/srv/other' }), lane('review'), lane('qa', { box: '~/later' })],
          tickets: []
        }
      }
    }
  }

  it('keeps one path per project and host, the later lane winning', () => {
    expect(remotePathsFromLanes(stateWithLanePaths())).toEqual({ '/code/app': { box: '~/later', other: '/srv/other' } })
  })

  it('copies them on the first read only', () => {
    const settings = new Map<string, string>()
    let stateReads = 0
    const store: SettingsStore = {
      readSetting: (key) => settings.get(key),
      setSetting: (key, value) => settings.set(key, value),
      getState: () => {
        stateReads += 1
        return stateWithLanePaths()
      }
    }
    const listNoHosts = () => []
    expect(readMachineSettings(store, listNoHosts).remoteRepoPaths).toEqual({ '/code/app': { box: '~/later', other: '/srv/other' } })
    settings.set(SETTING_REMOTE_REPO_PATHS, JSON.stringify({ '/code/app': { box: '~/moved' } }))
    expect(readMachineSettings(store, listNoHosts).remoteRepoPaths).toEqual({ '/code/app': { box: '~/moved' } })
    expect(stateReads).toBe(1)
  })
})
