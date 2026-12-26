// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { launchOnMachine, type AutoRunChoice, type BoardAutoRunDefaults } from '@/shared/autoRun'
import { effectiveMachine, type AutoRunLaunchEntry, type LeadOrchestratorSettings, type SwimLane, type Ticket } from '@/shared/projectTypes'
import { useMachinesStore } from '@/stores/machines'
import AutoRunConfirmModal from './AutoRunConfirmModal.vue'

const PROJECT_PATH = '/code/app'
const REMOTE_MACHINE = 'pc'

const boardDefaults = ref<BoardAutoRunDefaults>({})
const isLeadOrchestratorRunning = vi.fn(async () => false)
const leadOrchestratorSettings = ref<LeadOrchestratorSettings>({})

vi.mock('./boardContext', () => ({
  useBoardContext: () => ({
    agents: computed(() => [
      {
        id: 'claude-code',
        name: 'Claude Code',
        command: 'claude',
        sessionNameArgs: ['--name'],
        backgroundArgs: ['--bg'],
        backgroundStopArgs: ['stop'],
        backgroundListArgs: ['agents', '--json']
      },
      { id: 'codex', name: 'Codex', command: 'codex' },
      { id: 'hermes', name: 'Hermes', command: 'hermes', autoApprovePromptArgs: ['chat', '--yolo', '-q'] }
    ]),
    autoRunDefaults: boardDefaults,
    board: computed(() => ({ leadOrchestratorSettings: leadOrchestratorSettings.value })),
    openInStore: { selectedId: 'ghostty' },
    projectPath: computed(() => PROJECT_PATH),
    store: { isLeadOrchestratorRunning }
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

const emittedPicks = async (wrapper: ReturnType<typeof mountWithRemoteMachine>) => {
  await wrapper.findAll('button').find((button) => button.text() === 'Run')!.trigger('click')
  const [[picks]] = wrapper.emitted('confirm') as [[AutoRunChoice]]
  return picks
}

describe('AutoRunConfirmModal start picks', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    boardDefaults.value = { agentId: 'codex', terminalId: 'warp', machine: REMOTE_MACHINE }
  })

  it('starts on the board defaults for a lane that sets nothing', async () => {
    const picks = await emittedPicks(mountWithRemoteMachine())

    expect(picks).toMatchObject({ agentId: 'codex', terminalId: 'warp', machine: REMOTE_MACHINE })
  })

  it('starts on the lane value where the lane sets one', async () => {
    boardDefaults.value = { agentId: 'codex', terminalId: 'warp' }
    const laneWithAgent = { ...lane, autoRunAgentId: 'claude-code' }
    const wrapper = mount(AutoRunConfirmModal, { props: { lane: laneWithAgent, tickets: [ticketWithoutMachine] } })
    const picks = await emittedPicks(wrapper)

    expect(picks).toMatchObject({ agentId: 'claude-code', terminalId: 'warp' })
  })

  it('starts on a lone ticket\'s own agent and model over the lane\'s', async () => {
    boardDefaults.value = {}
    const laneWithAgent = { ...lane, autoRunAgentId: 'claude-code' }
    const codexTicket = { ...ticketWithoutMachine, agentId: 'codex', model: 'gpt-5' } as Ticket
    const wrapper = mount(AutoRunConfirmModal, { props: { lane: laneWithAgent, tickets: [codexTicket] } })
    const picks = await emittedPicks(wrapper)

    expect(picks).toMatchObject({ agentId: 'codex', model: 'gpt-5' })
  })
})

describe('AutoRunConfirmModal machine pick', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    boardDefaults.value = {}
  })

  it('runs tickets without their own machine on the picked machine, and keeps a forced Local ticket local', async () => {
    const wrapper = mountWithRemoteMachine()
    const ticketMachineLabel = wrapper.findAll('label').find((label) => label.text().startsWith('Ticket agents run on'))!
    const ticketMachineSelect = ticketMachineLabel.find('select')
    await ticketMachineSelect.setValue(REMOTE_MACHINE)

    expect(wrapper.text()).toContain('#2 runs on Local')
    await wrapper.findAll('button').find((button) => button.text() === 'Run')!.trigger('click')

    const [[picks]] = wrapper.emitted('confirm') as [[AutoRunChoice]]
    expect(picks.machine).toBe(REMOTE_MACHINE)
    const machineOfRun = (ticket: Ticket) => effectiveMachine(ticket, { autoRunHost: picks.machine })
    const launchedMachines = [ticketWithoutMachine, ticketForcedLocal].map(
      (ticket) => launchOnMachine(launchEntryFor(ticket), machineOfRun(ticket)).launch.machine
    )
    expect(launchedMachines).toEqual([REMOTE_MACHINE, undefined])
  })

  it('keeps the orchestrator column when headless, offering None plus agents that can run in the background', async () => {
    const wrapper = mountWithRemoteMachine()
    const columnHeadings = () => wrapper.findAll('.auto-run-column > .eyebrow').map((heading) => heading.text())
    const orchestratorColumn = () => wrapper.findAll('.auto-run-column')[1]
    const orchestratorAgentSelect = () => orchestratorColumn().find('select')

    expect(columnHeadings()).toEqual(['Ticket agents', 'Orchestrator'])
    const shellLabel = wrapper.findAll('label').find((label) => label.text().startsWith('Each opens in its own'))!
    await shellLabel.find('select').setValue('headless')

    expect(columnHeadings()).toEqual(['Ticket agents', 'Orchestrator'])
    const optionTexts = orchestratorAgentSelect().findAll('option').map((option) => option.text())
    expect(optionTexts).toEqual(['None', 'Claude Code'])
    expect(orchestratorColumn().text()).not.toContain('Machine')
  })

  it('honours the orchestrator machine pick in headless mode', async () => {
    const wrapper = mountWithRemoteMachine()
    const shellLabel = wrapper.findAll('label').find((label) => label.text().startsWith('Each opens in its own'))!
    await shellLabel.find('select').setValue('headless')
    const orchestratorColumn = wrapper.findAll('.auto-run-column')[1]
    await orchestratorColumn.find('select').setValue('claude-code')
    const orchestratorMachineLabel = orchestratorColumn.findAll('label').find((label) => label.text().startsWith('Machine'))!
    await orchestratorMachineLabel.find('select').setValue(REMOTE_MACHINE)

    const picks = await emittedPicks(wrapper)

    expect(picks).toMatchObject({ terminalId: 'headless', orchestratorAgentId: 'claude-code', orchestratorMachine: REMOTE_MACHINE })
  })
})

describe('AutoRunConfirmModal auto-approve', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    boardDefaults.value = { agentId: 'hermes', terminalId: 'ghostty' }
  })

  const autoApproveBox = (wrapper: ReturnType<typeof mountWithRemoteMachine>) =>
    wrapper.findAll('label').find((label) => label.text().includes('--yolo'))

  it('leaves auto-approve off unless the user ticks it', async () => {
    const wrapper = mount(AutoRunConfirmModal, { props: { lane, tickets: [ticketWithoutMachine] } })

    expect(autoApproveBox(wrapper)).toBeDefined()
    expect((await emittedPicks(wrapper)).autoApprove).toBe(false)
  })

  it('passes auto-approve on when ticked', async () => {
    const wrapper = mount(AutoRunConfirmModal, { props: { lane, tickets: [ticketWithoutMachine] } })
    await autoApproveBox(wrapper)!.find('input').setValue(true)

    expect((await emittedPicks(wrapper)).autoApprove).toBe(true)
  })

  it('hides the option for agents without it and for headless runs', async () => {
    const wrapper = mount(AutoRunConfirmModal, { props: { lane, tickets: [ticketWithoutMachine] } })
    const agentSelect = wrapper.find('select')
    await agentSelect.setValue('codex')
    expect(autoApproveBox(wrapper)).toBeUndefined()

    await agentSelect.setValue('hermes')
    const shellLabel = wrapper.findAll('label').find((label) => label.text().startsWith('Each opens in its own'))!
    await autoApproveBox(wrapper)!.find('input').setValue(true)
    await shellLabel.find('select').setValue('headless')

    expect(autoApproveBox(wrapper)).toBeUndefined()
    expect((await emittedPicks(wrapper)).autoApprove).toBe(false)
  })
})

describe('AutoRunConfirmModal Lead orchestrator (#254)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    boardDefaults.value = { agentId: 'claude-code', terminalId: 'ghostty' }
    isLeadOrchestratorRunning.mockResolvedValue(false)
  })

  const mountModal = () => mount(AutoRunConfirmModal, { props: { lane, tickets: [ticketWithoutMachine] } })
  const sessionsSection = (wrapper: ReturnType<typeof mountModal>) => wrapper.find('.auto-run-sessions')
  const leadBox = (wrapper: ReturnType<typeof mountModal>) =>
    sessionsSection(wrapper).findAll('label').find((label) => label.text().includes('Start a Lead orchestrator'))!.find('input')

  it('holds the shell picker and the Lead checkbox in a Sessions section, unchecked by default', async () => {
    const wrapper = mountModal()
    await flushPromises()

    expect(sessionsSection(wrapper).find('.eyebrow').text()).toBe('Sessions')
    expect(sessionsSection(wrapper).find('select[aria-label="Shell"]').exists()).toBe(true)
    expect(wrapper.findAll('.auto-run-column select[aria-label="Shell"]')).toHaveLength(0)
    expect((leadBox(wrapper).element as HTMLInputElement).checked).toBe(false)
    expect((await emittedPicks(wrapper)).startsLeadOrchestrator).toBe(false)
  })

  it('asks for a Lead orchestrator when ticked', async () => {
    const wrapper = mountModal()
    await flushPromises()
    await leadBox(wrapper).setValue(true)

    expect((await emittedPicks(wrapper)).startsLeadOrchestrator).toBe(true)
  })

  it('shows a live Lead as checked and disabled, and never asks for a second one', async () => {
    isLeadOrchestratorRunning.mockResolvedValue(true)
    const wrapper = mountModal()
    await flushPromises()
    const box = leadBox(wrapper).element as HTMLInputElement

    expect(box.checked).toBe(true)
    expect(box.disabled).toBe(true)
    expect(sessionsSection(wrapper).text()).toContain('Lead orchestrator already running: AUTORUN-LEAD-ORCHESTRATOR · app#')
    expect(isLeadOrchestratorRunning).toHaveBeenCalledWith(PROJECT_PATH)
    expect((await emittedPicks(wrapper)).startsLeadOrchestrator).toBe(false)
  })

  it('locks the box when headless has no orchestrator agent that can be messaged', async () => {
    const wrapper = mountModal()
    await flushPromises()
    await leadBox(wrapper).setValue(true)
    await sessionsSection(wrapper).find('select[aria-label="Shell"]').setValue('headless')
    await flushPromises()
    const box = leadBox(wrapper).element as HTMLInputElement

    expect(box.disabled).toBe(true)
    expect(box.checked).toBe(false)
    expect(sessionsSection(wrapper).text()).toContain('Headless needs an orchestrator agent that can be messaged')
    expect((await emittedPicks(wrapper)).startsLeadOrchestrator).toBe(false)
  })
})

describe("AutoRunConfirmModal with the Lead's own agent", () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    boardDefaults.value = { agentId: 'claude-code', orchestratorAgentId: 'claude-code', terminalId: 'ghostty' }
    isLeadOrchestratorRunning.mockResolvedValue(false)
  })
  afterEach(() => {
    leadOrchestratorSettings.value = {}
  })

  const mountModal = async (startsOrchestratorOnly = false) => {
    const wrapper = mount(AutoRunConfirmModal, { props: { lane, tickets: [ticketWithoutMachine], startsOrchestratorOnly } })
    await flushPromises()
    return wrapper
  }
  const hintOf = (wrapper: Awaited<ReturnType<typeof mountModal>>) => wrapper.find('#auto-run-lead-hint').text()
  const HINT_START = 'One board-wide session that watches every lane orchestrator.'

  it('keeps the column hint without one', async () => {
    expect(hintOf(await mountModal())).toBe(
      `${HINT_START} Uses the Orchestrator agent, model and machine. Prompt: Settings → Lead Orchestrator.`
    )
  })

  it('names the agent and model the Lead runs on', async () => {
    leadOrchestratorSettings.value = { orchestratorAgentId: 'codex', orchestratorModel: 'gpt-5' }
    const settingsNote = 'Agent, model and prompt: Settings → Lead Orchestrator.'
    expect(hintOf(await mountModal())).toBe(`${HINT_START} Runs Codex (gpt-5) on the Orchestrator machine. ${settingsNote}`)

    leadOrchestratorSettings.value = { orchestratorAgentId: 'codex' }
    expect(hintOf(await mountModal(true))).toBe(`${HINT_START} Runs Codex on the machine above. ${settingsNote}`)
  })

  it('locks the box for Headless only when that agent cannot be messaged', async () => {
    leadOrchestratorSettings.value = { orchestratorAgentId: 'codex' }
    const wrapper = await mountModal()
    const box = wrapper.find<HTMLInputElement>('[aria-describedby="auto-run-lead-hint"]')
    await box.setValue(true)
    expect(box.element.disabled).toBe(false)

    await wrapper.find('select[aria-label="Shell"]').setValue('headless')

    expect(box.element.disabled).toBe(true)
    expect(hintOf(wrapper)).toBe(
      "Headless needs a Lead agent that can be messaged, and Codex can't be. Change it in Settings → Lead Orchestrator → Agent."
    )
    expect((await emittedPicks(wrapper)).startsLeadOrchestrator).toBe(false)

    leadOrchestratorSettings.value = { orchestratorAgentId: 'claude-code' }
    await flushPromises()
    expect(box.element.disabled).toBe(false)
  })
})

describe('AutoRunConfirmModal with no tickets to run (#301)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    boardDefaults.value = { agentId: 'claude-code', model: 'opus', terminalId: 'warp' }
    isLeadOrchestratorRunning.mockResolvedValue(false)
  })

  const mountEmpty = (startsOrchestratorOnly = true) => mount(AutoRunConfirmModal, { props: { lane, tickets: [], startsOrchestratorOnly } })
  const runButton = (wrapper: ReturnType<typeof mountEmpty>) => wrapper.findAll('button').find((button) => button.text() === 'Run')!

  it('shows only the orchestrator picks, naming what they inherit', async () => {
    const wrapper = mountEmpty()
    const inheritedOptions = wrapper.findAll('.auto-run-column option[value=""]').map((option) => option.text())

    expect(wrapper.find('.auto-run-title').text()).toBe('Start Idea orchestrator')
    expect(wrapper.find('.is-two-column').exists()).toBe(false)
    expect(wrapper.findAll('.auto-run-column')).toHaveLength(1)
    expect(inheritedOptions[0]).toBe('Claude Code (default)')
    expect(wrapper.text()).toContain('Opens in its own')
    expect(wrapper.text()).not.toMatch(/ticket agent|worktrees|project directory|--yolo/i)
    expect(await emittedPicks(wrapper)).toMatchObject({ agentId: 'claude-code', terminalId: 'warp', orchestratorAgentId: '' })
  })

  it('blocks Run on headless until an orchestrator agent is picked', async () => {
    const wrapper = mountEmpty()
    await wrapper.find('select[aria-label="Shell"]').setValue('headless')

    expect(runButton(wrapper).attributes('disabled')).toBeDefined()
    const hintId = runButton(wrapper).attributes('aria-describedby')
    expect(wrapper.find(`#${hintId}`).text()).toBe('Pick an orchestrator agent to start.')

    await wrapper.find('.auto-run-column select').setValue('claude-code')
    expect(runButton(wrapper).attributes('disabled')).toBeUndefined()
    expect(runButton(wrapper).attributes('aria-describedby')).toBeUndefined()
  })

  it('offers no orchestrator start when a ticket run loses its tickets while open', () => {
    expect(mountEmpty(false).find('.auto-run-title').text()).not.toContain('orchestrator')
  })
})
