import { describe, expect, it } from 'vitest'

import {
  type SwimLane,
  type Ticket
} from './tickets'
import {
  createDefaultBoard,
  getUnassignedLane,
  UNASSIGNED_LANE_ID
} from './board'
import {
  laneHasAgentWork
} from './moveRules'
import {
  agentForTicket,
  agentPromptTokenHelp,
  agentShellCommand,
  availableAgents,
  DEFAULT_AGENT,
  isContextFilePath,
  laneFolderName,
  laneTitleToken,
  normalizeSemanticVersion,
  ticketAgentPrompt,
  ticketSessionName,
  ticketShellCommand,
  TRACKER_DATABASE_PATH
} from './agents'
import {
  buildAutoRunLaunch,
  ticketBranchName
} from './autoRun'
import {
  buildOrchestratorLaunch,
  orchestratorAgentChoice
} from './orchestrator'
import {
  createDefaultBoardPreferences,
  LANE_MODAL_FIELDS,
  TICKET_MODAL_FIELDS,
  toggleLaneModalField,
  toggleLaneModalFieldInLane
} from './preferences'

describe('ticketShellCommand', () => {
  const lane = (overrides: Partial<SwimLane> = {}): SwimLane => ({
    id: 'in-development',
    name: 'In Development',
    agentPrompt: '',
    agentFilePath: '',
    ...overrides
  })

  const ticket = (overrides: Partial<Ticket> = {}): Ticket => ({
    id: 'ticket-1',
    number: 7,
    laneId: 'in-development',
    title: 'Add the thing',
    description: 'Make it work.',
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides
  })

  it('leads with the lane prompt, then the ticket', () => {
    const command = ticketShellCommand(ticket(), lane({ agentPrompt: 'Ship small diffs.' }))
    expect(command).toBe(
      "claude --name '7-In-Development' 'Ship small diffs.\n\nTicket #7: Add the thing\nTicket id: ticket-1\nStatus: In Development\n\nNo orchestrator is watching this ticket: send no messages to other sessions.\n\nMake it work.'"
    )
  })

  it('puts an agent\'s prompt flags between the CLI and the prompt', () => {
    const hermes = availableAgents({}).find((agent) => agent.id === 'hermes')
    const command = ticketShellCommand(ticket({ description: '' }), lane(), hermes)
    expect(command).toBe("hermes chat --oneshot -q 'Ticket #7: Add the thing\nTicket id: ticket-1\nStatus: In Development\n\nNo orchestrator is watching this ticket: send no messages to other sessions.'")
  })

  it('hands opencode its TUI prompt on --prompt, not as the project-dir positional', () => {
    const opencode = availableAgents({}).find((agent) => agent.id === 'opencode')
    const command = ticketShellCommand(ticket({ description: '' }), lane(), opencode)
    expect(command).toBe("opencode --prompt 'Ticket #7: Add the thing\nTicket id: ticket-1\nStatus: In Development\n\nNo orchestrator is watching this ticket: send no messages to other sessions.'")
  })

  it('leaves agents with no session-name flag unnamed', () => {
    const codex = availableAgents({}).find((agent) => agent.id === 'codex')
    const command = ticketShellCommand(ticket({ description: '' }), lane(), codex)
    expect(command).toBe("codex 'Ticket #7: Add the thing\nTicket id: ticket-1\nStatus: In Development\n\nNo orchestrator is watching this ticket: send no messages to other sessions.'")
  })

  it('shell-quotes a session name the same way as the prompt', () => {
    expect(agentShellCommand(DEFAULT_AGENT, 'go', { sessionName: "Bob's run" })).toBe("claude --name 'Bob'\\''s run' 'go'")
    expect(agentShellCommand(DEFAULT_AGENT, 'go', { model: 'opus', sessionName: 'Ticket #7' })).toBe("claude --model 'opus' --name 'Ticket #7' 'go'")
    expect(agentShellCommand(DEFAULT_AGENT, 'go')).toBe("claude 'go'")
  })

  it('defaults Claude Code to Opus 5.5, one of its listed models', () => {
    expect(DEFAULT_AGENT.defaultModel).toBe('claude-opus-5-5')
    expect(DEFAULT_AGENT.models).toContain('claude-opus-5-5')
    const defaultModelCommand = agentShellCommand(DEFAULT_AGENT, 'go', { model: DEFAULT_AGENT.defaultModel })
    expect(defaultModelCommand).toBe("claude --model 'claude-opus-5-5' 'go'")
  })

  it('omits an empty lane prompt and description rather than leaving blank gaps', () => {
    const command = ticketShellCommand(ticket({ description: '   ' }), lane())
    expect(command).toBe("claude --name '7-In-Development' 'Ticket #7: Add the thing\nTicket id: ticket-1\nStatus: In Development\n\nNo orchestrator is watching this ticket: send no messages to other sessions.'")
  })

  it('never starts the prompt with "-", which a CLI would parse as an option', () => {
    const bulletLane = lane({ agentPrompt: '- Create a PRD.\n- Add it to the ticket.' })
    const prompt = ticketAgentPrompt(ticket(), bulletLane)
    expect(prompt).toBe(
      'Instructions:\n- Create a PRD.\n- Add it to the ticket.\n\nTicket #7: Add the thing\nTicket id: ticket-1\nStatus: In Development\n\nNo orchestrator is watching this ticket: send no messages to other sessions.\n\nMake it work.'
    )
    const flagLikeLane = lane({ agentPrompt: '--dry-run first.' })
    expect(ticketAgentPrompt(ticket(), flagLikeLane)).toMatch(/^Instructions:\n--dry-run first\./)
  })

  describe('next lane tokens', () => {
    const tokenPrompt = 'move to {{next_lane}} ({{next_lane_id}})'
    const ideaLane = lane({ id: 'idea', name: 'Idea', agentPrompt: tokenPrompt, nextLaneId: 'prd' })
    const boardLanes = [
      ideaLane,
      lane({ id: 'prd', name: 'PRD' }),
      lane({ id: 'in-pr', name: 'Merge Request' }),
      getUnassignedLane(createDefaultBoard())
    ]
    const ideaTicket = (overrides: Partial<Ticket> = {}) => ticket({ laneId: 'idea', ...overrides })
    const promptFor = (promptTicket: Ticket, promptLane = ideaLane) =>
      ticketAgentPrompt(promptTicket, promptLane, { lanes: boardLanes })

    it("fills the lane's Next Lane name and id", () => {
      expect(promptFor(ideaTicket())).toMatch(/^move to PRD \(prd\)\n\n/)
    })

    it("uses the ticket's Next Lane override", () => {
      expect(promptFor(ideaTicket({ moveToLaneId: 'in-pr' }))).toMatch(/^move to Merge Request \(in-pr\)/)
    })

    it("falls back to the lane's Next Lane when the override is the ticket's own lane", () => {
      expect(promptFor(ideaTicket({ moveToLaneId: 'idea' }))).toMatch(/^move to PRD \(prd\)/)
    })

    it('renders none without a Next Lane', () => {
      const deadEndLane = { ...ideaLane, nextLaneId: undefined }
      expect(promptFor(ideaTicket(), deadEndLane)).toMatch(/^move to none \(none\)/)
    })

    it('names the unassigned lane No status', () => {
      expect(promptFor(ideaTicket({ moveToLaneId: UNASSIGNED_LANE_ID }))).toMatch(/^move to No status \(unassigned\)/)
    })

    it('falls back to the id for a lane missing from the board', () => {
      const deletedNextLane = { ...ideaLane, nextLaneId: 'gone' }
      expect(promptFor(ideaTicket(), deletedNextLane)).toMatch(/^move to gone \(gone\)/)
    })

    it('fills tokens in the Agent markdown file context', () => {
      const agentFileContext = { filePath: '/p/AgentPrompt.md', content: 'then {{next_lane}}' }
      const prompt = ticketAgentPrompt(ideaTicket(), ideaLane, { lanes: boardLanes, agentFileContext })
      expect(prompt).toContain('Additional context (from /p/AgentPrompt.md):\nthen PRD')
    })

    it('matches tokens case-insensitively and leaves unknown ones', () => {
      const mixedCaseLane = { ...ideaLane, agentPrompt: '{{Next_Lane}} {{NEXT_LANE_ID}} {{foo}}' }
      expect(promptFor(ideaTicket(), mixedCaseLane)).toMatch(/^PRD prd \{\{foo\}\}/)
    })

    it('never fills tokens in the ticket title or description', () => {
      const prompt = promptFor(ideaTicket({ title: 'About {{next_lane}}', description: 'Go {{next_lane_id}}' }))
      expect(prompt).toContain('Ticket #7: About {{next_lane}}')
      expect(prompt).toContain('Go {{next_lane_id}}')
    })

    it('lists both tokens in the agent prompt tip', () => {
      const help = agentPromptTokenHelp()
      expect(help).toContain('{{next_lane}}:')
      expect(help).toContain('{{next_lane_id}}:')
      expect(help).not.toContain('No {{variables}}')
    })
  })

  it('leaves a prompt that does not start with "-" unchanged', () => {
    const prompt = ticketAgentPrompt(ticket(), lane({ agentPrompt: 'Ship it.' }))
    expect(prompt).toBe('Ship it.\n\nTicket #7: Add the thing\nTicket id: ticket-1\nStatus: In Development\n\nNo orchestrator is watching this ticket: send no messages to other sessions.\n\nMake it work.')
  })

  it('carries every filled-in ticket field as context', () => {
    const richTicket = ticket({
      labels: ['ui', 'bug'],
      branchName: 'feat/thing',
      worktreePath: '/code/app-thing',
      pullRequestUrl: 'https://github.com/o/r/pull/4',
      externalUrl: 'https://github.com/o/r/issues/3',
      checklist: [
        { text: 'spec', done: true },
        { text: 'build', done: false }
      ]
    })
    const prompt = ticketAgentPrompt(richTicket, lane(), { assigneeName: 'Local' })
    expect(prompt).toContain('Assignee: Local')
    expect(prompt).toContain('Labels: ui, bug')
    expect(prompt).toContain('Branch: feat/thing')
    expect(prompt).toContain('Worktree: /code/app-thing')
    expect(prompt).toContain('Pull request: https://github.com/o/r/pull/4')
    expect(prompt).toContain('Source: https://github.com/o/r/issues/3')
    expect(prompt).toContain('Checklist:\n- [x] spec\n- [ ] build')
  })

  // Hiding modal fields is display-only: ticketAgentPrompt takes no preferences, so
  // a hidden field with a value still reaches the agent and an empty one never does.
  it('sends filled fields and drops empty ones', () => {
    const filledTicket = ticket({ description: 'Make it pop', labels: ['ui'], branchName: 'feat/pop', version: undefined })
    const prompt = ticketAgentPrompt(filledTicket, lane())
    expect(prompt).toContain('Make it pop')
    expect(prompt).toContain('Labels: ui')
    expect(prompt).toContain('Branch: feat/pop')
    expect(prompt).not.toContain('Version:')
  })

  // Hiding lane settings fields is display-only too (#115): the prompt is built from
  // the lane itself, so a hidden lane prompt still reaches the agent.
  it('sends the same prompt whatever lane settings fields are hidden', () => {
    const promptLane = lane({ agentPrompt: 'Ship it.' })
    const promptBefore = ticketAgentPrompt(ticket(), promptLane)

    const everyFieldHidden = LANE_MODAL_FIELDS.reduce(
      (preferences, field) => {
        const hiddenOnBoard = toggleLaneModalField(preferences, field.id)
        return toggleLaneModalFieldInLane(hiddenOnBoard, promptLane.id, field.id)
      },
      createDefaultBoardPreferences()
    )
    expect(everyFieldHidden.hiddenLaneModalFields).toHaveLength(LANE_MODAL_FIELDS.length)
    expect(everyFieldHidden.hiddenLaneModalFieldsByLane[promptLane.id]).toHaveLength(LANE_MODAL_FIELDS.length)

    const promptAfter = ticketAgentPrompt(ticket(), promptLane)
    expect(promptAfter).toBe(promptBefore)
    expect(promptAfter).toContain('Ship it.')

    const promptlessLane = lane({ agentPrompt: '' })
    const promptWithoutInstructions = ticketAgentPrompt(ticket(), promptlessLane)
    expect(promptWithoutInstructions).not.toContain('Instructions')
  })

  // #136: pins each field's section + order so the Display list, closed-eye list and lane modal stay in sync.
  it('puts every lane settings field in the Agent, Orchestrator or Auto Run section', () => {
    const fieldIdsIn = (section: string) =>
      LANE_MODAL_FIELDS.filter((field) => field.section === section).map((field) => field.id)

    expect(fieldIdsIn('agent')).toEqual(['agentPrompt', 'agentFile', 'output'])
    expect(fieldIdsIn('orchestrator')).toEqual([
      'orchestratorPrompt',
      'orchestratorFile',
      'orchestratorPoll',
      'orchestratorAgent',
      'orchestratorModel'
    ])
    expect(fieldIdsIn('autoRun')).toEqual([
      'autoRunAgent',
      'autoRunShell',
      'autoRunModel',
      'autoRunMachine',
      'worktrees',
      'nextLane',
      'agentSetsVersion',
      'closesTicket'
    ])
    expect(fieldIdsIn('header')).toEqual(['fullAuto'])
    const sectionedFieldCount = ['header', 'agent', 'orchestrator', 'autoRun'].flatMap(fieldIdsIn).length
    expect(sectionedFieldCount).toBe(LANE_MODAL_FIELDS.length)
  })

  it('puts every ticket modal field in the Details, Git, Links & Images, Checklist, Time in lanes or Agent completion section', () => {
    const fieldIdsIn = (section: string) =>
      TICKET_MODAL_FIELDS.filter((field) => field.section === section).map((field) => field.id)

    expect(fieldIdsIn('details')).toEqual(['status', 'assignee', 'description', 'labels', 'version'])
    expect(fieldIdsIn('git')).toEqual(['branch', 'worktree', 'pullRequest'])
    expect(fieldIdsIn('links')).toEqual(['externalLinks', 'images'])
    expect(fieldIdsIn('checklist')).toEqual(['checklist'])
    expect(fieldIdsIn('time')).toEqual(['laneTimes'])
    expect(fieldIdsIn('agent')).toEqual(['agent', 'model', 'machine', 'nextLane', 'lastAgentRun'])
    expect(fieldIdsIn('header')).toEqual(['fullAuto'])
    const sectionedFieldCount = ['header', 'details', 'git', 'links', 'checklist', 'time', 'agent']
      .flatMap(fieldIdsIn).length
    expect(sectionedFieldCount).toBe(TICKET_MODAL_FIELDS.length)
  })

  it('lists external links only when the ticket has some', () => {
    const linkedTicket = ticket({ externalLinks: ['https://figma.com/f', 'https://slack.com/t'] })
    expect(ticketAgentPrompt(linkedTicket, lane())).toContain('Links:\n- https://figma.com/f\n- https://slack.com/t')
    expect(ticketAgentPrompt(ticket(), lane())).not.toContain('Links:')
    expect(ticketAgentPrompt(ticket({ externalLinks: [] }), lane())).not.toContain('Links:')
  })

  it('lists attachment paths only when the ticket has some', () => {
    const attachedTicket = ticket({ images: ['/data/attachments/t1/a.png', '/data/attachments/t1/u/spec.pdf'] })
    expect(ticketAgentPrompt(attachedTicket, lane())).toContain(
      'Attachments (open each path to view it):\n- /data/attachments/t1/a.png\n- /data/attachments/t1/u/spec.pdf'
    )
    expect(ticketAgentPrompt(ticket(), lane())).not.toContain('Attachments')
    expect(ticketAgentPrompt(ticket({ images: [] }), lane())).not.toContain('Attachments')
  })

  it('ends with the lane output target and permission to reuse an existing location', () => {
    const prompt = ticketAgentPrompt(ticket(), lane({ outputTarget: 'a new folder called PRD' }))
    const outputSection = prompt.split('\n\n').at(-1)
    expect(outputSection).toContain('Output: a new folder called PRD')
    expect(outputSection).toContain('use it as-is without asking')
  })

  it('suggests models per agent, and a saved agent brings its own', () => {
    const builtInAgents = availableAgents({})
    const modelsOf = (agents: typeof builtInAgents, agentId: string) =>
      agents.find((agent) => agent.id === agentId)?.models
    expect(modelsOf(builtInAgents, 'claude-code')).toEqual(expect.arrayContaining(['fable', 'opus', 'claude-opus-5-5']))
    expect(modelsOf(builtInAgents, 'codex')?.length).toBeGreaterThan(0)
    expect(modelsOf(builtInAgents, 'opencode')?.every((model) => model.includes('/'))).toBe(true)
    expect(modelsOf(builtInAgents, 'codex')).toEqual(expect.arrayContaining(['gpt-6.3-astra', 'gpt-6.2-sol', 'gpt-6.2-astra']))
    expect(modelsOf(builtInAgents, 'opencode')).toEqual(expect.arrayContaining(['openai/gpt-6.3-astra', 'google/gemini-4-neon']))
    expect(modelsOf(builtInAgents, 'hermes')).toEqual(expect.arrayContaining(['gemini/gemini-4-neon']))

    const savedCodex = { id: 'codex', name: 'My Codex', command: 'codex', headlessArgs: [], modelArgs: ['-m'], models: ['my-model'] }
    expect(modelsOf(availableAgents({ agents: [savedCodex] }), 'codex')).toEqual(['my-model'])
  })

  it('appends detected models after the built-ins, without duplicates, and leaves saved agents alone', () => {
    const detected = { codex: ['gpt-6.3-astra', 'gpt-7-nova'], 'claude-code': ['claude-opus-6'], aider: ['x'] }
    const modelsOf = (agents: ReturnType<typeof availableAgents>, agentId: string) =>
      agents.find((agent) => agent.id === agentId)?.models ?? []
    const builtInCodexModels = modelsOf(availableAgents({}), 'codex')

    const merged = availableAgents({}, detected)
    expect(modelsOf(merged, 'codex')).toEqual([...builtInCodexModels, 'gpt-7-nova'])
    expect(modelsOf(merged, 'claude-code').at(-1)).toBe('claude-opus-6')
    expect(modelsOf(merged, 'hermes')).toEqual(modelsOf(availableAgents({}), 'hermes'))

    const savedCodex = { id: 'codex', name: 'My Codex', command: 'codex', headlessArgs: [], models: ['mine'] }
    const aider = { id: 'aider', name: 'Aider', command: 'aider', headlessArgs: [] }
    const withSaved = availableAgents({ agents: [savedCodex, aider] }, detected)
    expect(modelsOf(withSaved, 'codex')).toEqual(['mine'])
    expect(modelsOf(withSaved, 'aider')).toEqual([])
  })

  it("runs the ticket's chosen agent, falling back to the default", () => {
    const aider = { id: 'aider', name: 'Aider', command: 'aider', headlessArgs: ['--yes'] }
    const agents = availableAgents({ agents: [aider] })
    expect(agentForTicket(ticket({ agentId: 'aider' }), agents)).toBe(aider)
    expect(agentForTicket(ticket(), agents)).toBe(DEFAULT_AGENT)
    expect(ticketShellCommand(ticket(), lane(), aider)).toMatch(/^aider '/)
    expect(agents.map((agent) => agent.id)).toEqual(['claude-code', 'codex', 'hermes', 'opencode', 'aider'])

    const savedCodex = { id: 'codex', name: 'My Codex', command: '/opt/bin/codex', headlessArgs: [] }
    const withSavedCodex = availableAgents({ agents: [savedCodex] })
    expect(withSavedCodex.filter((agent) => agent.id === 'codex')).toEqual([savedCodex])

    const savedOpencode = {
      id: 'opencode',
      name: 'opencode (yolo)',
      command: 'opencode',
      headlessArgs: ['run', '--dangerously-skip-permissions'],
      promptArgs: ['--prompt']
    }
    const withSavedOpencode = availableAgents({ agents: [savedOpencode] })
    expect(withSavedOpencode.filter((agent) => agent.id === 'opencode')).toEqual([savedOpencode])
  })

  it('never names the lane file path on its own: the file is read, not referenced', () => {
    const command = ticketShellCommand(ticket({ description: '' }), lane({ agentFilePath: 'docs/dev.md' }))
    expect(command).not.toContain('docs/dev.md')
  })

  it('adds the lane file text after the box text, never in place of it', () => {
    const agentFileContext = { filePath: '/code/app/docs/dev.md', content: 'Run the linter.\n' }
    const prompt = ticketAgentPrompt(ticket(), lane({ agentPrompt: 'Write a PRD.' }), { agentFileContext })
    expect(prompt.startsWith('Write a PRD.\n\nAdditional context (from /code/app/docs/dev.md):\nRun the linter.\n\nTicket #7')).toBe(true)
  })

  it('gives only the file text as context when the box is empty', () => {
    const agentFileContext = { filePath: 'docs/dev.txt', content: 'Run the linter.' }
    const prompt = ticketAgentPrompt(ticket(), lane(), { agentFileContext })
    expect(prompt.startsWith('Additional context (from docs/dev.txt):\nRun the linter.\n\nTicket #7')).toBe(true)
  })

  it('skips a blank file and an old app-written copy of the box text', () => {
    const withoutFile = ticketAgentPrompt(ticket(), lane({ agentPrompt: 'Write a PRD.' }))
    for (const content of ['  \n', 'Write a PRD.\n']) {
      const agentFileContext = { filePath: 'docs/dev.md', content }
      const prompt = ticketAgentPrompt(ticket(), lane({ agentPrompt: 'Write a PRD.' }), { agentFileContext })
      expect(prompt).toBe(withoutFile)
    }
  })

  it('counts lane agent work from the prompt or the file text, not the path alone', () => {
    expect(laneHasAgentWork(lane({ agentFilePath: 'docs/dev.md' }))).toBe(false)
    expect(laneHasAgentWork(lane({ agentFilePath: 'docs/dev.md' }), true)).toBe(true)
    expect(laneHasAgentWork(lane({ agentPrompt: 'Write a PRD.' }))).toBe(true)
  })

  it("escapes a description's own single quotes so the shell string stays closed", () => {
    const command = ticketShellCommand(ticket({ description: "don't break" }), lane())
    expect(command).toBe("claude --name '7-In-Development' 'Ticket #7: Add the thing\nTicket id: ticket-1\nStatus: In Development\n\nNo orchestrator is watching this ticket: send no messages to other sessions.\n\ndon'\\''t break'")
  })
  it("uses a ticket's own branch, else a short one from its number and first title words", () => {
    expect(ticketBranchName(ticket({ branchName: 'feat/mine' }))).toBe('feat/mine')
    expect(ticketBranchName(ticket({ number: 31, title: 'Cmd+Shift+F will bring focus to the filter' }))).toBe(
      't31-cmd-shift-f'
    )
    expect(ticketBranchName(ticket({ number: 9, title: '  "Go"!  ' }))).toBe('t9-go')
    expect(ticketBranchName(ticket({ number: 9, title: '???' }))).toBe('t9')
  })
})

describe('laneTitleToken', () => {
  it('sanitizes control characters and tabs in a lane name', () => {
    expect(laneTitleToken({ id: 'dev', name: '\tIn\u001b Dev\n' })).toBe('In-Dev')
  })

  it('falls back to the lane id for an empty name', () => {
    expect(laneTitleToken({ id: 'dev', name: ' \u0007 ' })).toBe('dev')
  })
})

describe('ticketSessionName', () => {
  it('is the ticket number and lane', () => {
    expect(ticketSessionName({ number: 99 }, { id: 'prd', name: 'PRD' })).toBe('99-PRD')
  })
})

describe('laneFolderName', () => {
  it('turns spaces and path separators into hyphens', () => {
    expect(laneFolderName('In Review')).toBe('In-Review')
    expect(laneFolderName('QA/Release\\Prep')).toBe('QA-Release-Prep')
  })

  it('strips characters filesystems reject', () => {
    expect(laneFolderName('a:b*c?d"e<f>g|h')).toBe('abcdefgh')
  })

  it('never yields a path separator or a leading dot from a traversal name', () => {
    const folderName = laneFolderName('../../etc/passwd')
    expect(folderName).not.toMatch(/[/\\]/)
    expect(folderName.startsWith('.')).toBe(false)
    expect(laneFolderName('.hidden')).toBe('hidden')
  })

  it('falls back when the name sanitizes to nothing', () => {
    expect(laneFolderName('  ')).toBe('lane')
    expect(laneFolderName('- -')).toBe('lane')
    expect(laneFolderName('..')).toBe('lane')
  })
})

describe('semantic version', () => {
  const lane = (overrides: Partial<SwimLane> = {}): SwimLane => ({
    id: 'in-pr',
    name: 'In PR',
    agentPrompt: '',
    agentFilePath: '',
    ...overrides
  })
  const ticket = (overrides: Partial<Ticket> = {}): Ticket => ({
    id: 'ticket-1',
    number: 7,
    laneId: 'in-pr',
    title: 'Add the thing',
    description: 'Make it work.',
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides
  })

  it('normalizes valid versions and rejects the rest', () => {
    expect(normalizeSemanticVersion(' 1.4.0 ')).toBe('1.4.0')
    expect(normalizeSemanticVersion('v2.0.1')).toBe('2.0.1')
    expect(normalizeSemanticVersion('1.0.0-rc.1+build.5')).toBe('1.0.0-rc.1+build.5')
    expect(normalizeSemanticVersion('   ')).toBeUndefined()
    for (const invalid of ['1.2', '1.2.3.4', '01.2.3', 'v', 'latest']) {
      expect(normalizeSemanticVersion(invalid)).toBeNull()
    }
  })

  it('lists the version in ticket metadata only when set', () => {
    const withVersion = ticketAgentPrompt(ticket({ worktreePath: '/wt', version: '1.4.0' }), lane())
    expect(withVersion).toContain('Worktree: /wt\nVersion: 1.4.0')
    expect(ticketAgentPrompt(ticket(), lane())).not.toContain('Version:')
  })

  it('tells the agent how to set the version only in lanes with the toggle on', () => {
    const context = { projectPath: "/code/o'brien" }
    const unchanged = ticketAgentPrompt(ticket(), lane(), context)
    expect(unchanged).toBe("Ticket #7: Add the thing\nProject id: /code/o'brien\nTicket id: ticket-1\nStatus: In PR\n\nNo orchestrator is watching this ticket: send no messages to other sessions.\n\nMake it work.")

    const prompt = ticketAgentPrompt(ticket(), lane({ agentSetsVersion: true }), context)
    expect(prompt).toContain("Make it work.\n\nSemantic version: you decide whether this ticket's work needs a version")
    expect(prompt).toContain(`sqlite3 "${TRACKER_DATABASE_PATH}" 'UPDATE tickets SET version = `)
    expect(prompt).toContain("WHERE id = '\\''ticket-1'\\'';")
    expect(prompt).not.toContain('number =')
  })

  it('points the version command at a supplied database path', () => {
    // Single-quoted so a $ or quote in the path can't expand or break the command.
    const context = { projectPath: '/code/app', databasePath: '/tmp/$user "x"/project-tracker.sqlite' }
    const prompt = ticketAgentPrompt(ticket(), lane({ agentSetsVersion: true }), context)
    expect(prompt).toContain(`sqlite3 '/tmp/$user "x"/project-tracker.sqlite' 'UPDATE tickets SET version = `)
    expect(prompt).not.toContain(TRACKER_DATABASE_PATH)
  })

  it('keeps the version sentence but drops the command without a project path', () => {
    const prompt = ticketAgentPrompt(ticket(), lane({ agentSetsVersion: true }))
    expect(prompt).toContain("Leave it unset if it doesn't apply yet.")
    expect(prompt).not.toContain('sqlite3')
  })
})

describe('agent model', () => {
  const agents = availableAgents({})
  const byId = (id: string) => agents.find((agent) => agent.id === id)!
  const modelLane: SwimLane = { id: 'dev', name: 'Dev', agentPrompt: '', agentFilePath: '' }
  const modelTicket = (number: number): Ticket => ({
    id: `ticket-${number}`,
    number,
    laneId: 'dev',
    title: 'Model work',
    description: '',
    createdAt: '2026-01-01T00:00:00.000Z'
  })

  it('puts each built-in model flag before the prompt flags, model quoted', () => {
    expect(agentShellCommand(byId('claude-code'), 'p', { model: 'opus' })).toBe("claude --model 'opus' 'p'")
    expect(agentShellCommand(byId('codex'), 'p', { model: 'gpt-5' })).toBe("codex -m 'gpt-5' 'p'")
    expect(agentShellCommand(byId('opencode'), 'p', { model: 'anthropic/claude' })).toBe(
      "opencode -m 'anthropic/claude' --prompt 'p'"
    )
    expect(agentShellCommand(byId('hermes'), 'p', { model: 'gemini/gemini-4-neon' })).toBe(
      "hermes --provider 'gemini' -m 'gemini-4-neon' chat -q 'p'"
    )
    expect(agentShellCommand(byId('hermes'), 'p', { model: 'my-alias' })).toBe("hermes -m 'my-alias' chat -q 'p'")
    expect(agentShellCommand(byId('hermes'), 'p', { model: 'gemini/--yolo' })).toBe("hermes chat -q 'p'")
  })

  it('exits Hermes after a ticket run\'s one query but keeps other Hermes launches interactive', () => {
    expect(agentShellCommand(byId('hermes'), 'p', { ticketRun: true })).toBe("hermes chat --oneshot -q 'p'")
    expect(agentShellCommand(byId('hermes'), 'p')).toBe("hermes chat -q 'p'")
  })

  it('runs Hermes with --yolo only when auto-approve is chosen, and ignores it for agents without the option', () => {
    expect(agentShellCommand(byId('hermes'), 'p', { ticketRun: true, autoApprove: true })).toBe("hermes chat --yolo --oneshot -q 'p'")
    expect(agentShellCommand(byId('hermes'), 'p', { ticketRun: true, autoApprove: false })).toBe("hermes chat --oneshot -q 'p'")
    expect(agentShellCommand(byId('opencode'), 'p', { ticketRun: true, autoApprove: true })).toBe("opencode --prompt 'p'")
  })

  it('adds no flag for an empty, blank or "-"-prefixed model', () => {
    for (const model of [undefined, '', '   ', '--dangerously-skip-permissions']) {
      expect(agentShellCommand(DEFAULT_AGENT, 'p', { model })).toBe("claude 'p'")
    }
  })

  it('adds no flag for an agent that cannot take a model', () => {
    const aider = { id: 'aider', name: 'Aider', command: 'aider', headlessArgs: [] }
    expect(agentShellCommand(aider, 'p', { model: 'some-model' })).toBe("aider 'p'")
  })

  it('carries the model into an Auto Run launch', () => {
    const entry = buildAutoRunLaunch(modelTicket(3), modelLane, DEFAULT_AGENT, {}, false, 'sonnet')
    expect(entry.launch.command.startsWith("claude --model 'sonnet' ")).toBe(true)
  })

  it('falls back to the ticket agent and its model when the lane names no orchestrator', () => {
    const ticketChoice = { agent: byId('codex'), model: 'gpt-5' }
    expect(orchestratorAgentChoice({}, ticketChoice, agents)).toEqual(ticketChoice)
    expect(orchestratorAgentChoice({ orchestratorModel: 'gpt-5-mini' }, ticketChoice, agents)).toEqual({
      agent: byId('codex'),
      model: 'gpt-5-mini'
    })
  })

  it('uses the lane orchestrator agent with its own model, not the ticket model', () => {
    const ticketChoice = { agent: DEFAULT_AGENT, model: 'opus' }
    const choice = orchestratorAgentChoice({ orchestratorAgentId: 'codex' }, ticketChoice, agents)
    expect(choice).toEqual({ agent: byId('codex'), model: undefined })
    const entries = [1, 2].map((number) => buildAutoRunLaunch(modelTicket(number), modelLane, DEFAULT_AGENT, {}, false))
    const context = { projectPath: '/p', lanes: [modelLane], terminalId: 'iterm2', terminalLabel: 'iTerm2', appDefaultPrompt: 'Watch {{tickets}}' }
    const tab = buildOrchestratorLaunch(modelLane, entries, choice.agent, context, 'gpt-5-mini')!
    expect(tab.command.startsWith("codex -m 'gpt-5-mini' ")).toBe(true)
  })
})

describe('isContextFilePath', () => {
  it('accepts .md and .txt files and an empty field, nothing else', () => {
    expect(isContextFilePath('')).toBe(true)
    expect(isContextFilePath('docs/Guide.MD')).toBe(true)
    expect(isContextFilePath('notes.txt')).toBe(true)
    expect(isContextFilePath('docs/.md')).toBe(false)
    expect(isContextFilePath('~/.zshrc')).toBe(false)
  })
})

describe('remote run prompt (#167)', () => {
  const remoteLane: SwimLane = {
    id: 'dev',
    name: 'In Development',
    agentPrompt: 'Build it.',
    agentFilePath: '',
    agentSetsVersion: true,
    fullAuto: true
  }
  const remoteTicket: Ticket = {
    id: 'ticket-7',
    number: 7,
    laneId: 'dev',
    title: 'Add the thing',
    description: 'Make it work.',
    createdAt: '2026-01-01T00:00:00.000Z',
    worktreePath: '/Users/me/code/app/.worktrees/t7',
    images: ['/Users/me/attachments/shot.png'],
    moveRules: 'tests pass'
  }
  const sessionContext = {
    projectPath: '/code/app',
    sessionId: 'abc',
    tabTitle: '7-In-Development',
    orchestratorName: 'AUTORUN-ORCHESTRATOR-IN-DEVELOPMENT · app#1a2b3c'
  }

  describe('cross-project identifiers (#261)', () => {
    const projectContext = { ...sessionContext, projectName: 'Org/app' }
    const identifierLines = 'Ticket #7: Add the thing\nProject: Org/app\nProject id: /code/app\nTicket id: ticket-7\nStatus: In Development'

    it('names the project and ticket ids right under the ticket header', () => {
      expect(ticketAgentPrompt(remoteTicket, remoteLane, projectContext)).toContain(identifierLines)
    })

    it('keeps the ids in remote prompts, which drop local paths only', () => {
      const prompt = ticketAgentPrompt(remoteTicket, remoteLane, { ...projectContext, remoteHost: 'box' })
      expect(prompt).toContain(identifierLines)
      expect(prompt).not.toContain('Worktree:')
    })

    it('asks for ticket id and project name in every orchestrator message', () => {
      const terminalPrompt = ticketAgentPrompt(remoteTicket, remoteLane, projectContext)
      const headlessPrompt = ticketAgentPrompt(remoteTicket, remoteLane, { ...projectContext, headlessSessionName: '7-In-Development' })
      const reference = '"ticket #7 (ticket id ticket-7, project Org/app)", in every message to the orchestrator.'
      expect(terminalPrompt).toContain(`Include both, and ${reference}`)
      expect(headlessPrompt).toContain(`Include your session name, and ${reference}`)
    })
  })

  it('drops every instruction that needs this Mac and says why', () => {
    const prompt = ticketAgentPrompt(remoteTicket, remoteLane, { ...sessionContext, remoteHost: 'box' })
    expect(prompt).not.toContain('sqlite3')
    expect(prompt).not.toContain('message to the orchestrator')
    expect(prompt).not.toContain('Move rules')
    expect(prompt).not.toContain('Full auto is on')
    expect(prompt).not.toContain('Worktree:')
    expect(prompt).not.toContain('shot.png')
    expect(prompt).not.toContain('Semantic version')
    expect(prompt).toContain('Running on box: the tracker database and the orchestrator are not reachable.')
    expect(prompt).toContain('Exit only when nothing waits on you')
  })

  it('leaves the local prompt as it was', () => {
    const prompt = ticketAgentPrompt(remoteTicket, remoteLane, sessionContext)
    expect(prompt).toContain('sqlite3')
    expect(prompt).toContain('in every message to the orchestrator.')
    expect(prompt).toContain('Worktree: /Users/me/code/app/.worktrees/t7')
    expect(prompt).toContain('/Users/me/attachments/shot.png')
    expect(prompt).not.toContain('Running on')
  })

  it('states the orchestrator fact when it runs on the same host (#165)', () => {
    const prompt = ticketAgentPrompt(remoteTicket, remoteLane, { ...sessionContext, remoteHost: 'box', orchestratorHost: 'box' })
    expect(prompt).toContain('Running on box: the tracker database is not reachable. The orchestrator runs on this machine.')
    expect(prompt).not.toContain('the orchestrator are not reachable')
    expect(prompt).toContain('in every message to the orchestrator.')
  })

  it('tells local ticket agents the remote orchestrator cannot get their messages (#165)', () => {
    const prompt = ticketAgentPrompt(remoteTicket, remoteLane, { ...sessionContext, orchestratorHost: 'box' })
    expect(prompt).toContain('The orchestrator runs on box and cannot get messages from this machine: send it none.')
    expect(prompt).not.toContain('in every message to the orchestrator.')
    expect(prompt).not.toContain('Your orchestrator is')
    expect(prompt).toContain('sqlite3')
  })

  it('addresses only its own orchestrator, by exact session name (#234)', () => {
    const prompt = ticketAgentPrompt(remoteTicket, remoteLane, sessionContext)
    expect(prompt).toContain(
      'Your session id is abc; your tab is "7-In-Development". Your orchestrator is "AUTORUN-ORCHESTRATOR-IN-DEVELOPMENT · app#1a2b3c": send orchestrator messages only to it, and never message, resume or wake any other session. Include both, and "ticket #7 (ticket id ticket-7)", in every message to the orchestrator.'
    )
    expect(prompt).not.toContain('No orchestrator is watching')
  })

  it('tells a ticket with no orchestrator to message nobody (#234)', () => {
    const { orchestratorName, ...manualRun } = sessionContext
    const prompt = ticketAgentPrompt(remoteTicket, remoteLane, manualRun)
    expect(orchestratorName).toBeTruthy()
    expect(prompt).toContain('No orchestrator is watching this ticket: send no messages to other sessions.')
    expect(prompt).not.toContain('Your orchestrator is')
    expect(prompt).not.toContain('in every message to the orchestrator.')
  })

  it('keeps the not-reachable wording when the orchestrator is elsewhere (#165)', () => {
    const prompt = ticketAgentPrompt(remoteTicket, remoteLane, { ...sessionContext, remoteHost: 'box', orchestratorHost: 'vps' })
    expect(prompt).toContain('Running on box: the tracker database and the orchestrator are not reachable.')
  })
})
