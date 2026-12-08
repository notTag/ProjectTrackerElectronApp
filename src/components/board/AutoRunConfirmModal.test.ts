// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed } from 'vue'
import { launchOnMachine } from '@/shared/autoRun'
import { effectiveMachine, type AutoRunLaunchEntry, type SwimLane, type Ticket } from '@/shared/projectTypes'
import { useMachinesStore } from '@/stores/machines'
import AutoRunConfirmModal, { type AutoRunPicks } from './AutoRunConfirmModal.vue'

const PROJECT_PATH = '/code/app'
const REMOTE_MACHINE = 'pc'

vi.mock('./boardContext', () => ({
  useBoardContext: () => ({
    agents: computed(() => [{ id: 'claude-code', name: 'Claude Code', command: 'claude' }]),
    autoRunTerminal: () => ({ id: 'ghostty', label: 'Ghostty' }),
    projectPath: computed(() => PROJECT_PATH)
  })
}))

const lane = { id: 'idea', name: 'Idea', agentPrompt: '', agentFilePath: '' } as SwimLane
const ticketWithoutMachine = { id: 't1', number: 1, laneId: 'idea', title: 'One' } as Ticket
const ticketForcedLocal = { id: 't2', number: 2, laneId: 'idea', title: 'Two', machine: 'local' } as Ticket

const mountWithRemoteMachine = () => {
  const machines = useMachinesStore()
  machines.settings = {
    machines: [],
    sshConfigPath: '',
    configHosts: [REMOTE_MACHINE],
    remoteRepoPaths: { [PROJECT_PATH]: { [REMOTE_MACHINE]: '~/projects/app' } }
  }
  machines.loaded = true
  return mount(AutoRunConfirmModal, { props: { lane, tickets: [ticketWithoutMachine, ticketForcedLocal] } })
}

const launchEntryFor = (ticket: Ticket): AutoRunLaunchEntry => ({
  ticket,
  launch: { number: ticket.number, branchName: `t${ticket.number}`, command: 'claude', title: ticket.title },
  agentId: 'claude-code',
  sessionId: 'session'
})

describe('AutoRunConfirmModal machine pick', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('runs tickets without their own machine on the picked machine, and keeps a forced Local ticket local', async () => {
    const wrapper = mountWithRemoteMachine()
    const ticketMachineLabel = wrapper.findAll('label').find((label) => label.text().startsWith('Ticket agents run on'))!
    const ticketMachineSelect = ticketMachineLabel.find('select')
    await ticketMachineSelect.setValue(REMOTE_MACHINE)

    expect(wrapper.text()).toContain('#2 runs on Local')
    await wrapper.findAll('button').find((button) => button.text() === 'Run')!.trigger('click')

    const [[picks]] = wrapper.emitted('confirm') as [[AutoRunPicks]]
    expect(picks.machine).toBe(REMOTE_MACHINE)
    const machineOfRun = (ticket: Ticket) => effectiveMachine(ticket, { autoRunHost: picks.machine })
    const launchedMachines = [ticketWithoutMachine, ticketForcedLocal].map(
      (ticket) => launchOnMachine(launchEntryFor(ticket), machineOfRun(ticket)).launch.machine
    )
    expect(launchedMachines).toEqual([REMOTE_MACHINE, undefined])
  })

  it('splits ticket agent and orchestrator picks into two columns, and drops the orchestrator column when headless', async () => {
    const wrapper = mountWithRemoteMachine()
    const columnHeadings = () => wrapper.findAll('.auto-run-column > .eyebrow').map((heading) => heading.text())

    expect(columnHeadings()).toEqual(['Ticket agents', 'Orchestrator'])
    const shellLabel = wrapper.findAll('label').find((label) => label.text().startsWith('Each opens in its own'))!
    await shellLabel.find('select').setValue('headless')

    expect(columnHeadings()).toEqual(['Ticket agents'])
  })
})
