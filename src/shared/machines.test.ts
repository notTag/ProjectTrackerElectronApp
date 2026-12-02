import { describe, expect, it } from 'vitest'

import { effectiveMachine, isKnownMachine, machineLabel, remoteMachineOptions, type MachineSettings } from './machines'

const SETTINGS: MachineSettings = {
  machines: [{ id: 'm1', name: 'Hetzner', host: '203.0.113.7' }],
  sshConfigPath: '',
  configHosts: ['box'],
  remoteRepoPaths: {}
}

describe('effectiveMachine', () => {
  it('takes the ticket, then the lane, then Local', () => {
    expect(effectiveMachine({ machine: 'saved:m1' }, { autoRunHost: 'box' })).toBe('saved:m1')
    expect(effectiveMachine({}, { autoRunHost: 'box' })).toBe('box')
    expect(effectiveMachine({ machine: '' }, { autoRunHost: 'box' })).toBe('box')
    expect(effectiveMachine({}, {})).toBe('')
    expect(effectiveMachine({}, undefined)).toBe('')
  })

  it("lets a ticket force Local over its lane's machine", () => {
    expect(effectiveMachine({ machine: 'local' }, { autoRunHost: 'box' })).toBe('')
  })
})

describe('machine lists and labels', () => {
  it('lists each saved machine and each config host as its own item', () => {
    expect(remoteMachineOptions(SETTINGS)).toEqual([
      { ref: 'saved:m1', label: 'Hetzner' },
      { ref: 'box', label: 'box' }
    ])
  })

  it('marks a removed machine or a vanished alias as missing, never as another machine', () => {
    expect(isKnownMachine(SETTINGS, 'saved:m1')).toBe(true)
    expect(isKnownMachine(SETTINGS, 'saved:gone')).toBe(false)
    expect(isKnownMachine(SETTINGS, 'old-alias')).toBe(false)
    expect(machineLabel(SETTINGS, 'saved:gone')).toBe('Removed machine (missing)')
    expect(machineLabel(SETTINGS, 'old-alias')).toBe('old-alias (missing)')
    expect(machineLabel(SETTINGS, '')).toBe('Local')
  })
})
