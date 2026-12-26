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
  availableAgents,
  DEFAULT_AGENT,
  ORCHESTRATOR_FAILED_INSTRUCTION,
  shellQuote,
  quotedTrackerDatabasePath,
  ticketAgentPrompt,
  TRACKER_DATABASE_PATH
} from './agents'
import {
  buildAutoRunLaunch,
  buildHeadlessAutoRunEntry,
  HEADLESS_AUTO_RUN_ID,
  headlessOrchestratorEntries,
  ticketTabTitle
} from './autoRun'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { promptRules, rulesToPrompt } from './moveRules'
import {
  knownLeadOrchestratorSettings,
  buildHeadlessOrchestratorLaunch,
  buildOrchestratorLaunch,
  laneInstructionsSection,
  laneOrchestratorPrompt,
  laneUsesAppDefaultPrompt,
  orchestratorPromptPatch,
  orchestratorPromptContext,
  withLaneInstructionsFolded,
  legacyLaneTemplate,
  legacySavedDefaultIsTemplate,
  type MachinePlacement,
  ORCHESTRATOR_PROMPT_TOKENS,
  placementFacts,
  orchestratorPrompt,
  orchestratorPromptMissingTokens,
  orchestratorPromptTokenHelp,
  withLaneInstructionsInlined,
  orchestratorSessionName,
  orchestratorTabTitle,
  leadOrchestratorTabTitle,
  leadOrchestratorSavedPrompt,
  buildLeadOrchestratorLaunch,
  leadOrchestratorPrompt,
  DEFAULT_LEAD_ORCHESTRATOR_PROMPT,
  isOrchestratorTabTitle,
  steppedOrchestratorPoll
} from './orchestrator'
import { rulesEditRewritesPrompt } from './moveRules'
import { CURRENT_ORCHESTRATOR_DEFAULT_PROMPT, ORCHESTRATOR_DEFAULT_PROMPT_VERSIONS, upgradedOrchestratorDefaultPrompt } from './orchestratorDefaultPrompts'

describe('Auto Run orchestrator', () => {
  const lane = (id: string, name: string, agentPrompt = ''): SwimLane => ({ id, name, agentPrompt, agentFilePath: '' })
  const inDev = lane('in-dev', 'In Development', 'Build it.')
  const boardLanes = [inDev, lane('in-pr', 'Merge Request', 'Review it.'), lane('done', 'Done'), getUnassignedLane(createDefaultBoard())]

  const ticket = (number: number, title: string): Ticket => ({
    id: `ticket-${number}`,
    number,
    laneId: 'in-dev',
    title,
    description: '',
    createdAt: '2026-01-01T00:00:00.000Z'
  })
  const entries = [ticket(12, 'First thing'), ticket(13, 'Second thing')].map((entry) =>
    buildAutoRunLaunch(entry, inDev, DEFAULT_AGENT, {}, true)
  )
  const sessionPrefix = (index: number) => (entries[index].sessionId ?? '').slice(0, 8)
  const AGENT_WITHOUT_RESUME = { ...DEFAULT_AGENT, sessionArgs: undefined, resumeArgs: undefined }
  const withoutProjectIdentity = (prompt: string) => prompt.replace(/^Project: .*\nProject id: .*\n\n/, '')
  const context = (terminalId: string, terminalLabel = terminalId) => ({
    projectPath: "/Users/me/Code/it's-mine",
    projectName: 'Me/it-s-mine',
    lanes: boardLanes,
    terminalId,
    terminalLabel,
    appDefaultPrompt: CURRENT_ORCHESTRATOR_DEFAULT_PROMPT
  })

  it('lists handoff tabs by the ticket value, whatever the lanes say', () => {
    const promptWith = (ticketFullAuto: boolean, lanesFullAuto: boolean) => {
      const tickets = [{ ...ticket(12, 'First thing'), fullAuto: ticketFullAuto }]
      const launches = tickets.map((entry) => buildAutoRunLaunch(entry, inDev, DEFAULT_AGENT, {}, true))
      const lanes = boardLanes.map((boardLane) => ({ ...boardLane, fullAuto: lanesFullAuto }))
      return orchestratorPrompt(inDev, launches, { ...context('ghostty'), lanes })
    }
    const listedHandoffTab = 'handoff tabs "12-Merge-Request-First thing"'
    expect(promptWith(false, true)).not.toContain(listedHandoffTab)
    expect(promptWith(true, false)).toContain(listedHandoffTab)
  })

  describe('Lead orchestrator (#254)', () => {
    const leadContext = {
      projectPath: '/Users/me/work/app',
      projectName: 'app',
      lanes: [
        { id: 'dev', name: 'In Development', agentPrompt: 'Build it.' },
        { id: 'done', name: 'Done', agentPrompt: '' }
      ] as SwimLane[],
      terminalId: 'ghostty',
      terminalLabel: 'Ghostty',
      appDefaultPrompt: ''
    }

    it('titles the Lead per board, so two boards never share it, and keeps it in the orchestrator window', () => {
      const workTitle = leadOrchestratorTabTitle('/Users/me/work/app')
      const ossTitle = leadOrchestratorTabTitle('/Users/me/oss/app')

      expect(workTitle).toMatch(/^AUTORUN-LEAD-ORCHESTRATOR · app#[0-9a-f]{6}$/)
      expect(workTitle).not.toBe(ossTitle)
      expect(isOrchestratorTabTitle(workTitle)).toBe(true)
      expect(Array.from(leadOrchestratorTabTitle(`/code/${'🚀'.repeat(300)}`)).length).toBeLessThanOrEqual(100)
    })

    it('falls back to the app default for a blank saved prompt', () => {
      expect(leadOrchestratorSavedPrompt({ leadOrchestratorPrompt: '  ' })).toBe(DEFAULT_LEAD_ORCHESTRATOR_PROMPT)
      expect(leadOrchestratorSavedPrompt({ leadOrchestratorPrompt: '- Mine.' })).toBe('- Mine.')
    })

    it('launches the saved prompt plus the board context and the app safety rules', () => {
      const launch = buildLeadOrchestratorLaunch({ agent: DEFAULT_AGENT }, leadContext, { leadOrchestratorPrompt: '- Post a board summary.' })

      expect(launch.title).toBe(leadOrchestratorTabTitle(leadContext.projectPath))
      expect(launch.command).toContain('Post a board summary.')
      expect(launch.command).toContain(`dev — In Development — "${orchestratorTabTitle({ name: 'In Development' }, leadContext.projectPath)}"`)
      expect(launch.command).toContain('sqlite3 -readonly')
      expect(launch.command).toContain('done — Done — no agent work')
      expect(launch.command).toContain('get name of every tab of every window')
      expect(launch.command).toContain('Never close any tab')
    })

    it('points a Lead on another machine at the lane orchestrators, not the local ticket DB', () => {
      const remoteContext = { ...leadContext, placement: { orchestratorHost: 'build-box' } }

      const prompt = leadOrchestratorPrompt(remoteContext, { leadOrchestratorPrompt: '- Post a board summary.' })

      expect(prompt).not.toContain('sqlite3')
      expect(prompt).toContain("the ticket DB lives on the user's Mac")
    })

    it('orders prompt, markdown file, board context, poll step and safety rules', () => {
      const additionalContext = { filePath: '/docs/lead.md', content: 'Ship on {{lane_name}} Fridays.' }

      const prompt = leadOrchestratorPrompt({ ...leadContext, additionalContext }, { leadOrchestratorPrompt: '- Mine.' })

      const parts = [
        '- Mine.',
        'Additional context (from /docs/lead.md):\nShip on {{lane_name}} Fridays.',
        'Board context (from the app):',
        'Polling (from the app; replaces any other polling interval',
        'Rules from the app (these override the prompt above):'
      ]
      const offsets = parts.map((part) => prompt.indexOf(part))
      expect(offsets).not.toContain(-1)
      expect(offsets).toEqual([...offsets].sort((first, second) => first - second))
    })

    it('polls on the saved interval, 2 minutes when nothing is saved', () => {
      const defaultPrompt = leadOrchestratorPrompt(leadContext, {})
      const slowPrompt = leadOrchestratorPrompt(leadContext, { leadOrchestratorSettings: { orchestratorPollMinutes: 15 } })

      expect(defaultPrompt.match(/sleep \d+/g)).toEqual(['sleep 120'])
      expect(defaultPrompt).not.toContain('Additional context')
      expect(slowPrompt).toContain('On start, then every 15 minutes (sleep 900)')
    })

    it('keeps polling on another machine even when polling is off', () => {
    const remoteContext = { ...leadContext, placement: { orchestratorHost: 'build-box' } }
    const leadOrchestratorSettings = { orchestratorPollActive: false, orchestratorPollMinutes: 3 }

    expect(leadOrchestratorPrompt(remoteContext, { leadOrchestratorSettings })).toContain('On start, then every 3 minutes (sleep 180)')
  })

  it('drops a saved agent that no longer exists together with its model', () => {
    const settings = { orchestratorAgentId: 'removed', orchestratorModel: 'my-model', orchestratorPollMinutes: 3 }

    expect(knownLeadOrchestratorSettings(settings, [])).toEqual({ orchestratorPollMinutes: 3 })
  })

  it('checks once and then waits for messages when polling is off', () => {
      const prompt = leadOrchestratorPrompt(leadContext, { leadOrchestratorSettings: { orchestratorPollActive: false } })

      expect(prompt).not.toMatch(/sleep \d+/)
      expect(prompt).toContain('check the board once')
      expect(prompt).toContain('a message from a lane orchestrator or the user')
    })
  })

  describe('orchestratorTabTitle', () => {
    it('upper-cases the lane name and joins whitespace runs with one hyphen', () => {
      expect(orchestratorTabTitle({ name: 'In Development' }, '')).toBe('AUTORUN-ORCHESTRATOR-IN-DEVELOPMENT')
      expect(orchestratorTabTitle({ name: '  merge \t request\n' }, '')).toBe('AUTORUN-ORCHESTRATOR-MERGE-REQUEST')
    })

    it('names the project folder, so same-named lanes on two boards never share a title', () => {
      const workTitle = orchestratorTabTitle({ name: 'Merge Request' }, '/Users/me/work/app/')
      const ossTitle = orchestratorTabTitle({ name: 'Merge Request' }, '/Users/me/oss/app')
      expect(workTitle).toMatch(/^AUTORUN-ORCHESTRATOR-MERGE-REQUEST · app#[0-9a-f]{6}$/)
      expect(ossTitle).toMatch(/^AUTORUN-ORCHESTRATOR-MERGE-REQUEST · app#[0-9a-f]{6}$/)
      expect(workTitle).not.toBe(ossTitle)
    })

    it('keeps the project suffix when a long lane name is cut', () => {
      const title = orchestratorTabTitle({ name: 'x'.repeat(150) }, '/Users/me/Code/app')
      expect(Array.from(title).length).toBeLessThanOrEqual(100)
      expect(title).toMatch(/ · app#[0-9a-f]{6}$/)
    })

    it('stays within what main accepts for a long lane name', () => {
      const title = orchestratorTabTitle({ name: '🚀'.repeat(300) }, '/code/app')
      expect(title.length).toBeLessThanOrEqual(200)
      expect(title.startsWith('AUTORUN-ORCHESTRATOR-🚀')).toBe(true)
      expect(title).not.toMatch(/\p{Cc}/u)
    })

    it('never ends on a bare prefix', () => {
      expect(orchestratorTabTitle({ name: '   ' }, '')).toBe('AUTORUN-ORCHESTRATOR-LANE')
    })
  })

  describe('lane orchestrator files', () => {
    const promptRoot = join(__dirname, '../../SwimlaneAgentPrompt')
    const laneFilePaths = readdirSync(promptRoot)
      .map((laneFolder) => join(promptRoot, laneFolder, 'AgentOrchestratorPrompt.md'))
      .filter(existsSync)
    const launchedPrompt = (filePath: string) =>
      orchestratorPrompt(inDev, entries, {
        ...context('ghostty'),
        additionalContext: { filePath, content: readFileSync(filePath, 'utf8') }
      })

    it.each(laneFilePaths)('never tells the orchestrator to end itself: %s', (filePath) => {
      const prompt = launchedPrompt(filePath)
      const selfCloseLines = prompt.split('\n').filter((line) => /close yourself/i.test(line))
      const unguardedSelfCloseLines = selfCloseLines.filter((line) => !/\bnever\b/i.test(line))
      expect(unguardedSelfCloseLines).toEqual([])
      expect(prompt).not.toContain('kill $PPID')
    })

    it('fills {{orchestrator_name}} with the full session name, project suffix included', () => {
      const ideaFilePath = join(promptRoot, 'Idea', 'AgentOrchestratorPrompt.md')
      const ideaFileContext = { filePath: ideaFilePath, content: readFileSync(ideaFilePath, 'utf8') }
      const launch = buildOrchestratorLaunch(inDev, entries, DEFAULT_AGENT, { ...context('ghostty'), additionalContext: ideaFileContext })
      const sessionName = launch.title
      const prompt = launchedPrompt(ideaFilePath)
      expect(sessionName).toMatch(/ · .+#[0-9a-f]{6}$/)
      expect(prompt).toContain(`named exactly ${sessionName} is listed`)
      expect(prompt).not.toContain(ORCHESTRATOR_PROMPT_TOKENS.orchestratorName)
    })
  })

  describe('orchestratorPromptTokenHelp', () => {
    it('lists every token, one per line, and marks the required ones', () => {
      const helpLines = orchestratorPromptTokenHelp().split('\n')
      expect(helpLines[0]).toBe('Variables:')
      for (const token of Object.values(ORCHESTRATOR_PROMPT_TOKENS)) {
        const tokenLine = helpLines.find((line) => line.startsWith(`${token}:`))
        const isRequired = token === ORCHESTRATOR_PROMPT_TOKENS.tickets || token === ORCHESTRATOR_PROMPT_TOKENS.ticketNumbers
        expect(tokenLine).toBeDefined()
        expect(tokenLine?.endsWith('(required)')).toBe(isRequired)
      }
    })
  })

  describe('app default prompt', () => {
    const allTokens = Object.values(ORCHESTRATOR_PROMPT_TOKENS)
    const FROZEN_VERSION_HASHES = [
      '8055d357cef189695670c373dfb816f51fdcf51af8c44e3d71ead983cf589fff',
      '0d83f7e530435751f475e7a2e2165c3dc5943eabbcff22e15c1e4e92718c266d'
    ]
    const sha256 = (text: string) => createHash('sha256').update(text).digest('hex')

    it('never changes a frozen version: a new template is appended', () => {
      const knownVersions = ORCHESTRATOR_DEFAULT_PROMPT_VERSIONS.slice(0, FROZEN_VERSION_HASHES.length)
      expect(knownVersions.map(sha256)).toEqual(FROZEN_VERSION_HASHES)
    })

    it('upgrades only an untouched older version to the latest', () => {
      const versions = ['old {{tickets}}', 'new {{tickets}}']
      expect(upgradedOrchestratorDefaultPrompt('old {{tickets}}', versions)).toBe('new {{tickets}}')
      expect(upgradedOrchestratorDefaultPrompt('old {{tickets}} edited', versions)).toBe('old {{tickets}} edited')
      expect(upgradedOrchestratorDefaultPrompt('new {{tickets}}', versions)).toBe('new {{tickets}}')
      expect(upgradedOrchestratorDefaultPrompt(CURRENT_ORCHESTRATOR_DEFAULT_PROMPT)).toBe(CURRENT_ORCHESTRATOR_DEFAULT_PROMPT)
    })

    it('round-trips through the Rules view, with and without inlined lane instructions', () => {
      expect(rulesEditRewritesPrompt(CURRENT_ORCHESTRATOR_DEFAULT_PROMPT)).toBe(false)
      for (const orchestratorPrompt of ['Close tabs fast.', '- Close tabs fast.\n- Report merged tickets.\n  Even late ones.']) {
        const inlined = withLaneInstructionsInlined(CURRENT_ORCHESTRATOR_DEFAULT_PROMPT, { ...inDev, orchestratorPrompt })
        expect(rulesEditRewritesPrompt(inlined)).toBe(false)
      }
    })

    it('launches the rule-format default without a leading "-" the CLI would read as an option', () => {
      const launch = buildOrchestratorLaunch(inDev, entries, DEFAULT_AGENT, context('ghostty', 'Ghostty'))
      expect(launch.command).toContain(" 'Project: Me/it-s-mine\n")
      expect(launch.command).not.toContain(" '- ")
    })

    it('fills the current version to a stable launch prompt', () => {
      const launched = orchestratorPrompt(inDev, entries, context('ghostty', 'Ghostty'))
      const withStableSessionIds = launched.replace(/[0-9a-f]{8}/g, '<id>')
      expect(withStableSessionIds).toMatchSnapshot()
    })

    it('holds launch-time tokens in place of everything lane-, board- and machine-specific', () => {
      const template = CURRENT_ORCHESTRATOR_DEFAULT_PROMPT
      expect(template).toContain('"{{lane_name}}" lane of project {{project_name}} (project id {{project_path}}).')
      expect(template).toContain('Match agent messages by ticket id, not #<N>')
      expect(template).toContain('still in the {{lane_id}} lane')
      expect(template).toContain('Loop:\n{{poll_step}}\n2.')
      expect(template).toContain('\n- {{ticket_state}}\n')
      expect(template.endsWith('\n{{lane_instructions}}')).toBe(true)
      const optionalTokens: string[] = [
        ORCHESTRATOR_PROMPT_TOKENS.nextLane,
        ORCHESTRATOR_PROMPT_TOKENS.nextLaneId,
        ORCHESTRATOR_PROMPT_TOKENS.machine,
        ORCHESTRATOR_PROMPT_TOKENS.databasePath,
        ORCHESTRATOR_PROMPT_TOKENS.orchestratorName,
        ORCHESTRATOR_PROMPT_TOKENS.ticketIds
      ]
      for (const token of allTokens.filter((token) => !optionalTokens.includes(token))) expect(template).toContain(token)
      for (const bakedIn of ['sleep', 'osascript', 'sqlite3', 'In Development', '/Users']) expect(template).not.toContain(bakedIn)
    })

    it('fills lane instructions, and leaves no blank lines behind when a lane has none', () => {
      const steered = { ...inDev, orchestratorPrompt: 'Poll every 2 minutes.' }
      const steeredPrompt = orchestratorPrompt(steered, entries, context('ghostty', 'Ghostty'))
      expect(steeredPrompt).toContain('Lane instructions')
      expect(steeredPrompt.endsWith('Poll every 2 minutes.')).toBe(true)
      const plainPrompt = orchestratorPrompt(inDev, entries, context('ghostty', 'Ghostty'))
      expect(plainPrompt).not.toMatch(/\n{3,}/)
      expect(plainPrompt.endsWith('Keep any open questions as the last thing on screen.')).toBe(true)
    })

    it('opens every orchestrator prompt with the project, even a saved one without project tokens', () => {
      const tokenless = { ...inDev, currentAgentOrchestratorPrompt: 'Watch {{tickets}} ({{ticket_numbers}}).' }
      const projectIdentity = "Project: Me/it-s-mine\nProject id: /Users/me/Code/it's-mine\n\n"
      const terminalPrompt = orchestratorPrompt(tokenless, entries, context('ghostty', 'Ghostty'))
      const headlessPrompt = buildHeadlessOrchestratorLaunch(tokenless, entries, { agent: DEFAULT_AGENT }, context('ghostty', 'Ghostty'), 'local').prompt
      expect(terminalPrompt.startsWith(projectIdentity)).toBe(true)
      expect(headlessPrompt.startsWith(projectIdentity)).toBe(true)
      const unnamedPrompt = orchestratorPrompt(tokenless, entries, { ...context('ghostty', 'Ghostty'), projectName: '' })
      expect(unnamedPrompt.startsWith("Project: /Users/me/Code/it's-mine\n")).toBe(true)
    })

    it('fills the project path and the local ticket query', () => {
      const launched = orchestratorPrompt(inDev, entries, context('ghostty', 'Ghostty'))
      expect(launched).toContain(`"In Development" lane of project Me/it-s-mine (project id /Users/me/Code/it's-mine).`)
      expect(launched).toContain(`Ticket state (read-only):\n  sqlite3 -readonly ${quotedTrackerDatabasePath()} `)
    })

    it('does not require the lane or poll tokens', () => {
      expect(orchestratorPromptMissingTokens('{{tickets}} {{ticket_numbers}}')).toEqual([])
    })

    it('reports only the missing ticket tokens', () => {
      expect(orchestratorPromptMissingTokens('{{tickets}} {{ticket_numbers}}')).toEqual([])
      expect(orchestratorPromptMissingTokens('{{tickets}} {{lanes}}')).toEqual(['{{ticket_numbers}}'])
      expect(orchestratorPromptMissingTokens('{{TICKETS}} {{Ticket_Numbers}}')).toEqual([])
      expect(orchestratorPromptMissingTokens('nothing')).toEqual(['{{tickets}}', '{{ticket_numbers}}'])
    })
  })

  describe('legacy saved lane defaults', () => {
    const projectPath = "/Users/me/Code/it's-mine"

    it('recognises the old per-lane template, database path token or literal', () => {
      const savedTemplate = legacyLaneTemplate('in-dev', projectPath, '')
      expect(savedTemplate).toContain('sqlite3 -readonly {{database_path}} ')
      expect(legacySavedDefaultIsTemplate(`${savedTemplate}\n`, 'in-dev', projectPath, '')).toBe(true)
      const withLiteralPath = savedTemplate.split('{{database_path}}').join(quotedTrackerDatabasePath())
      expect(legacySavedDefaultIsTemplate(withLiteralPath, 'in-dev', projectPath, '')).toBe(true)
    })

    it('treats an edited default, another lane or other lane instructions as custom', () => {
      const savedTemplate = legacyLaneTemplate('in-dev', projectPath, '')
      expect(legacySavedDefaultIsTemplate(`${savedTemplate} Also ping me.`, 'in-dev', projectPath, '')).toBe(false)
      expect(legacySavedDefaultIsTemplate(savedTemplate, 'in-pr', projectPath, '')).toBe(false)
      expect(legacySavedDefaultIsTemplate(savedTemplate, 'in-dev', projectPath, 'Close fast.')).toBe(false)
    })

    it('inlines old lane instructions when a lane takes its own prompt', () => {
      const steered = { ...inDev, orchestratorPrompt: 'Close fast.' }
      const inlined = withLaneInstructionsInlined('Watch {{tickets}}\n\n{{lane_instructions}}', steered)
      expect(inlined).toContain('Lane instructions')
      expect(inlined.endsWith('Close fast.')).toBe(true)
      expect(withLaneInstructionsInlined('Watch {{tickets}}', steered)).toBe('Watch {{tickets}}')
      expect(withLaneInstructionsInlined('{{Lane_Instructions}}', steered).endsWith('Close fast.')).toBe(true)
    })

    it('folds old lane instructions into a prompt with or without the token, and keeps the token when there are none', () => {
      const steered = { ...inDev, orchestratorPrompt: 'Close fast.' }
      const section = laneInstructionsSection('Close fast.')
      expect(withLaneInstructionsFolded('Watch {{tickets}}\n\n{{lane_instructions}}', steered)).toBe(`Watch {{tickets}}\n\n${section}`)
      expect(withLaneInstructionsFolded('Watch {{tickets}}\n', steered)).toBe(`Watch {{tickets}}\n\n${section}`)
      expect(withLaneInstructionsFolded('Watch {{lane_instructions}}', inDev)).toBe('Watch {{lane_instructions}}')
    })
  })

  describe('laneOrchestratorPrompt', () => {
    it('shows old lane instructions on top of the lane prompt or the app default', () => {
      const steered = { ...inDev, orchestratorPrompt: 'Close fast.' }
      const section = laneInstructionsSection('Close fast.')
      expect(laneOrchestratorPrompt(steered, 'Default {{tickets}}')).toBe(`Default {{tickets}}\n\n${section}`)
      expect(laneOrchestratorPrompt({ ...steered, currentAgentOrchestratorPrompt: 'Mine {{tickets}}' }, 'Default')).toBe(`Mine {{tickets}}\n\n${section}`)
    })

    it('launches board global orchestrator rules ahead of the lane prompt, never the agent ones', () => {
      const board = { ...createDefaultBoard(), globalAgentRules: ['Agent only.'], globalOrchestratorRules: ['Log every DB query.'] }
      const boardContext = orchestratorPromptContext(board, '/code/app', { id: 'ghostty', label: 'Ghostty' }, 'Watch {{tickets}}')
      const launched = orchestratorPrompt(inDev, entries, { ...context('ghostty', 'Ghostty'), globalRules: boardContext.globalRules })
      expect(withoutProjectIdentity(launched).startsWith('- Log every DB query.\n')).toBe(true)
      expect(launched).not.toContain('Agent only.')
    })

    it('keeps an app-default lane on the default when globals exist', () => {
      const appDefault = 'Watch {{tickets}}'
      const shownPrompt = laneOrchestratorPrompt(inDev, appDefault)
      expect(laneUsesAppDefaultPrompt(inDev)).toBe(true)
      expect(orchestratorPromptPatch(shownPrompt, appDefault).currentAgentOrchestratorPrompt).toBe('')
    })

    it('launches old lane instructions even when the lane prompt has no token', () => {
      const steered = { ...inDev, orchestratorPrompt: 'Close fast.', currentAgentOrchestratorPrompt: 'Watch {{ticket_numbers}}' }
      expect(orchestratorPrompt(steered, entries, context('ghostty', 'Ghostty'))).toContain('Close fast.')
    })
  })

  describe('orchestratorPromptPatch', () => {
    const appDefault = 'Intro {{tickets}}\n\n- Watch\n  - closely'

    it('saves an edit as the lane prompt and clears old lane instructions it now holds', () => {
      expect(orchestratorPromptPatch('- Watch {{tickets}}\n- Ping me', appDefault)).toEqual({
        currentAgentOrchestratorPrompt: '- Watch {{tickets}}\n- Ping me',
        orchestratorPrompt: ''
      })
    })

    it('follows the app default when the edit is blank, equal to it, or equal to it rewritten as rules', () => {
      const followsAppDefault = { currentAgentOrchestratorPrompt: '', orchestratorPrompt: '' }
      expect(orchestratorPromptPatch(`  ${appDefault}\n`, appDefault)).toEqual(followsAppDefault)
      expect(orchestratorPromptPatch(' \n ', appDefault)).toEqual(followsAppDefault)
      expect(orchestratorPromptPatch(rulesToPrompt(promptRules(appDefault)), appDefault)).toEqual(followsAppDefault)
    })

    it('a rule added on top of the shown prompt reaches the launched orchestrator prompt', () => {
      const ghostty = { ...context('ghostty', 'Ghostty'), appDefaultPrompt: '- Watch {{ticket_numbers}}' }
      const shownPrompt = laneOrchestratorPrompt(inDev, ghostty.appDefaultPrompt)
      const patch = orchestratorPromptPatch(`${shownPrompt}\n- Never merge on Fridays`, ghostty.appDefaultPrompt)
      const launched = orchestratorPrompt({ ...inDev, ...patch }, entries, ghostty)
      expect(withoutProjectIdentity(launched)).toBe(`- Watch ${entries.map(({ launch }) => launch.number).join(', ')}\n- Never merge on Fridays`)
    })
  })

  describe('orchestratorPrompt with a current prompt', () => {
    const ghostty = context('ghostty', 'Ghostty')
    const generated = orchestratorPrompt(inDev, entries, ghostty)

    it('a current prompt equal to the app default runs the same prompt', () => {
      for (const terminalContext of [ghostty, context('warp', 'Warp')]) {
        const overridden = { ...inDev, currentAgentOrchestratorPrompt: CURRENT_ORCHESTRATOR_DEFAULT_PROMPT }
        expect(orchestratorPrompt(overridden, entries, terminalContext)).toBe(orchestratorPrompt(inDev, entries, terminalContext))
      }
    })

    it('fills known tokens with launch data and leaves unknown ones', () => {
      const override = 'Watch:\n{{tickets}}\nIN ({{ticket_numbers}})\nIDS ({{ticket_ids}}) of {{project_name}}\n{{lanes}}\n{{terminal}}\n{{foo}}'
      const filled = orchestratorPrompt({ ...inDev, currentAgentOrchestratorPrompt: override }, entries, ghostty)
      expect(filled).toContain(`- #12 First thing — id ticket-12 — session ${sessionPrefix(0)} — tab "12-In-Development-First thing · ${sessionPrefix(0)}" — branch t12-first-thing`)
      expect(filled).toContain('IN (12, 13)')
      expect(filled).toContain("IDS ('ticket-12', 'ticket-13') of Me/it-s-mine")
      expect(filled).toContain('- done — Done — agent work: no')
      expect(filled).toContain('tell application "Ghostty" to get name of every tab of every window')
      expect(filled).toContain('{{foo}}')
      for (const token of Object.values(ORCHESTRATOR_PROMPT_TOKENS)) expect(filled).not.toContain(token)
      expect(filled).not.toContain('You report only')
    })

    it("fills this lane's Next Lane, case-insensitively", () => {
      const routedLane = { ...inDev, nextLaneId: 'in-pr', currentAgentOrchestratorPrompt: '{{tickets}} {{next_lane}} {{Next_Lane_Id}}' }
      expect(orchestratorPrompt(routedLane, entries, ghostty)).toMatch(/ Merge Request in-pr$/)
      const deadEndLane = { ...inDev, currentAgentOrchestratorPrompt: '{{next_lane}} {{next_lane_id}}' }
      expect(withoutProjectIdentity(orchestratorPrompt(deadEndLane, entries, ghostty))).toBe('none none')
    })

    it('does not expand a next lane token inside a ticket title', () => {
      const tricky = [ticket(16, 'About {{next_lane}}')].map((entry) => buildAutoRunLaunch(entry, inDev, DEFAULT_AGENT, {}, true))
      const routedLane = { ...inDev, nextLaneId: 'in-pr', currentAgentOrchestratorPrompt: '{{tickets}}' }
      expect(orchestratorPrompt(routedLane, tricky, ghostty)).toContain('#16 About {{next_lane}}')
    })

    it('follows the launch terminal in an edited prompt', () => {
      const lane = { ...inDev, currentAgentOrchestratorPrompt: '{{tickets}} {{ticket_numbers}}\n{{terminal}}' }
      expect(orchestratorPrompt(lane, entries, context('warp', 'Warp'))).toContain('kill -TERM <pid>')
    })

    it('does not expand a token that appears inside a ticket title', () => {
      const tricky = [ticket(14, 'About {{lanes}}'), ticket(15, 'Other')].map((entry) =>
        buildAutoRunLaunch(entry, inDev, DEFAULT_AGENT, {}, true)
      )
      const lane = { ...inDev, currentAgentOrchestratorPrompt: '{{tickets}}' }
      expect(orchestratorPrompt(lane, tricky, ghostty)).toContain('#14 About {{lanes}}')
    })

    it('uses the generated prompt for a whitespace-only current prompt', () => {
      const lane = { ...inDev, currentAgentOrchestratorPrompt: '  \n\t ' }
      expect(orchestratorPrompt(lane, entries, ghostty)).toBe(generated)
    })

    it("runs the lane's own prompt, else the app default from the context", () => {
      const appDefaultContext = { ...ghostty, appDefaultPrompt: 'App {{ticket_numbers}}' }
      const withCurrent = { ...inDev, currentAgentOrchestratorPrompt: 'Current {{ticket_numbers}}' }
      const withBlankCurrent = { ...inDev, currentAgentOrchestratorPrompt: ' \n\t ' }
      expect(withoutProjectIdentity(orchestratorPrompt(withCurrent, entries, appDefaultContext))).toBe('Current 12, 13')
      expect(withoutProjectIdentity(orchestratorPrompt(withBlankCurrent, entries, appDefaultContext))).toBe('App 12, 13')
      expect(withoutProjectIdentity(orchestratorPrompt(inDev, entries, appDefaultContext))).toBe('App 12, 13')
    })

    it('uses the app default only for a blank lane prompt', () => {
      expect(laneUsesAppDefaultPrompt(inDev)).toBe(true)
      expect(laneUsesAppDefaultPrompt({ ...inDev, currentAgentOrchestratorPrompt: '  ' })).toBe(true)
      expect(laneUsesAppDefaultPrompt({ ...inDev, currentAgentOrchestratorPrompt: 'Mine {{tickets}}' })).toBe(false)
    })

    it('appends the context file after the prompt under its own header', () => {
      const lane = { ...inDev, currentAgentOrchestratorPrompt: 'Watch {{ticket_numbers}}' }
      const additionalContext = { filePath: '/code/app/notes.md', content: '\nPing me on Slack.\n' }
      const withContext = orchestratorPrompt(lane, entries, { ...ghostty, additionalContext })
      expect(withoutProjectIdentity(withContext)).toBe('Watch 12, 13\n\nAdditional context (from /code/app/notes.md):\nPing me on Slack.')
      const generatedWithContext = orchestratorPrompt(inDev, entries, { ...ghostty, additionalContext })
      expect(generatedWithContext.startsWith(generated)).toBe(true)
    })

    it('fills the lane and poll tokens at launch, so a saved prompt follows renames and the poll stepper', () => {
      const saved = '{{lane_name}} ({{lane_id}}) {{ticket_numbers}}\n{{poll_step}}'
      const polling = { ...inDev, currentAgentOrchestratorPrompt: saved, orchestratorPollActive: true, orchestratorPollMinutes: 3 }
      expect(withoutProjectIdentity(orchestratorPrompt(polling, entries, ghostty))).toBe(
        'In Development (in-dev) 12, 13\n1. On start, then every 3 minutes (sleep 180), gather the state above.'
      )
      const renamedNeverPolls = { ...polling, name: 'Building', orchestratorPollActive: false }
      const filled = withoutProjectIdentity(orchestratorPrompt(renamedNeverPolls, entries, ghostty))
      expect(filled.startsWith('Building (in-dev) 12, 13\n1. On start, gather the state above once.')).toBe(true)
      expect(filled).toContain('Gather the state again only when a message from a ticket agent arrives.')
      expect(filled).not.toContain('{{')
    })

    it('skips a blank or absent context file', () => {
      const blankContext = { filePath: '/code/app/notes.md', content: ' \n ' }
      expect(orchestratorPrompt(inDev, entries, { ...ghostty, additionalContext: blankContext })).toBe(generated)
      expect(orchestratorPrompt(inDev, entries, { ...ghostty, additionalContext: undefined })).toBe(generated)
    })
  })

  describe('orchestratorPrompt', () => {
    const prompt = orchestratorPrompt(inDev, entries, context('ghostty', 'Ghostty'))

    it('lists every ticket with its title, tab title and branch', () => {
      expect(prompt).toContain(`- #12 First thing — id ticket-12 — session ${sessionPrefix(0)} — tab "12-In-Development-First thing · ${sessionPrefix(0)}" — branch t12-first-thing`)
      expect(prompt).toContain(`- #13 Second thing — id ticket-13 — session ${sessionPrefix(1)} — tab "13-In-Development-Second thing · ${sessionPrefix(1)}" — branch t13-second-thing`)
      expect(prompt).not.toContain('handoff tabs "')
    })

    // #124: a handoff's session id is picked at handoff, so only its title before " · <id>" is predicted.
    it('predicts handoff tabs without their session suffix when runs have session ids', () => {
      const fullAutoEntries = [buildAutoRunLaunch({ ...ticket(14, 'Third thing'), fullAuto: true }, inDev, DEFAULT_AGENT, {}, true)]
      const fullAutoPrompt = orchestratorPrompt(inDev, fullAutoEntries, context('ghostty', 'Ghostty'))
      const ownTab = fullAutoEntries[0].launch.title
      expect(fullAutoPrompt).toContain(`tab "${ownTab}" — branch t14-third-thing — handoff tabs "14-Merge-Request-Third thing"`)
      expect(fullAutoPrompt).not.toContain('"14-In-Development-Third thing"')
      expect(fullAutoPrompt).toContain('that title followed by " · " and an 8-character session id')
      expect(fullAutoPrompt).toContain("json_extract(agent_run_json, '\\''$.tabTitle'\\'') AS tab_title, description")
    })

    it('lists the tabs a full auto ticket opens in later lanes, so they get closed too', () => {
      const fullAutoTicket = { ...ticket(14, 'Third thing'), fullAuto: true }
      const fullAutoEntries = [buildAutoRunLaunch(fullAutoTicket, inDev, AGENT_WITHOUT_RESUME, {}, true)]
      const fullAutoPrompt = orchestratorPrompt(inDev, fullAutoEntries, context('ghostty', 'Ghostty'))
      expect(fullAutoPrompt).toContain('tab "14-In-Development-Third thing" — branch t14-third-thing — handoff tabs "14-Merge-Request-Third thing"')
    })

    it('gives a read-only DB query scoped to the project, and forbids writes', () => {
      expect(prompt).toContain(`sqlite3 -readonly "${TRACKER_DATABASE_PATH}" '`)
      const scopedSql = `WHERE project_path = '/Users/me/Code/it''s-mine' AND ((lane_id = '${inDev.id}' AND json_extract(agent_run_json, '$.laneId') = '${inDev.id}') OR number IN (<FOLLOWED>));`
      expect(prompt).toContain(shellQuote(scopedSql).slice(1))
      expect(prompt).toContain('Never write to the database')
    })

    it('watches the whole lane, so tickets handed in after launch are followed too', () => {
      expect(prompt).toContain('Watch this lane, not a fixed list.')
      expect(prompt).toContain(`Followed tickets: start with 12, 13. Every pass, each ticket the ticket query shows in the ${inDev.id} lane joins them`)
      expect(prompt).toContain(`5. When no ticket is left in the ${inDev.id} lane and every followed ticket is done`)
    })

    it('points both DB queries at the database the app opened', () => {
      const databasePath = '/tmp/x y/project999.sqlite'
      const warpPrompt = orchestratorPrompt(inDev, entries, { ...context('warp', 'Warp'), databasePath })
      const queriesOnAppDatabase = warpPrompt.split(`sqlite3 -readonly ${shellQuote(databasePath)} '`).length - 1
      expect(queriesOnAppDatabase).toBe(2)
      expect(warpPrompt).not.toContain(TRACKER_DATABASE_PATH)
    })

    it('points a saved prompt at the database the app opened, old literal path included', () => {
      const databasePath = '/tmp/x y/project999.sqlite'
      const pathBeforeRename = '$HOME/Library/Application Support/Project Tracker/project-tracker.sqlite'
      const savedPrompt = `Watch {{tickets}} ({{ticket_numbers}}) with sqlite3 -readonly "${TRACKER_DATABASE_PATH}" or "${pathBeforeRename}" and {{database_path}}`
      const savedLane = { ...inDev, currentAgentOrchestratorPrompt: savedPrompt }
      const launched = orchestratorPrompt(savedLane, entries, { ...context('ghostty', 'Ghostty'), databasePath })
      expect(launched.split(shellQuote(databasePath)).length - 1).toBe(3)
      expect(launched).not.toContain(pathBeforeRename)
      expect(launched).not.toContain(TRACKER_DATABASE_PATH)
    })

    it('leaves the no-write rule out of a saved prompt that dropped it', () => {
      const userEdited = { ...inDev, currentAgentOrchestratorPrompt: 'Watch {{tickets}} and create tickets as needed.' }
      const launched = orchestratorPrompt(userEdited, entries, context('ghostty', 'Ghostty'))
      expect(launched).not.toContain('Never write to the database')
    })

    it('flags which lanes still have agent work, the unassigned one included', () => {
      expect(prompt).toContain('- in-pr — Merge Request — agent work: yes')
      expect(prompt).toContain('- done — Done — agent work: no')
      expect(prompt).toContain(`- ${UNASSIGNED_LANE_ID} — No status — agent work: no`)
    })

    it('asks gh for each branch\'s PRs in every state', () => {
      expect(prompt).toContain('gh pr list --head <branch> --state all')
    })

    it("carries the chosen terminal's list and close recipes", () => {
      expect(prompt).toContain('tell application "Ghostty" to get name of every tab of every window')
      expect(prompt).toContain("'close tab t'")
      const iterm = orchestratorPrompt(inDev, entries, context('iterm2'))
      expect(iterm).toContain('tell application "iTerm"')
      expect(iterm).toContain("'close s'")
      const terminal = orchestratorPrompt(inDev, entries, context('terminal'))
      expect(terminal).toContain('custom title of t is "<TAB>"')
    })

    it('escapes the tab title backslash first, then double quote, then single quote', () => {
      for (const terminalId of ['ghostty', 'iterm2', 'terminal']) {
        const terminalPrompt = orchestratorPrompt(inDev, entries, context(terminalId))
        expect(terminalPrompt).toContain(String.raw`escaped in this order: \ as \\, then " as \", then ' as '\''`)
        expect(terminalPrompt).toContain(String.raw`so a "b" \c becomes a \"b\" \\c`)
      }
    })

    describe('holds a close while the user may be typing in the tab', () => {
      const guarded = (terminalId: string) => orchestratorPrompt(inDev, entries, context(terminalId))

      it('checks idle input against 30 seconds in every scriptable terminal and Warp', () => {
        for (const terminalId of ['ghostty', 'iterm2', 'terminal', 'warp']) {
          const terminalPrompt = guarded(terminalId)
          expect(terminalPrompt).toContain('HIDIdleTime')
          expect(terminalPrompt).toContain('idle is under 30 seconds')
          expect(terminalPrompt).toContain("don't close it this pass. A skipped close stays pending")
          expect(terminalPrompt).toContain('#N tab left open: you were typing in it')
          expect(terminalPrompt).toContain('A check that errors counts as the user typing.')
        }
      })

      it('skips only the focused tab of a frontmost Ghostty or iTerm', () => {
        expect(guarded('ghostty')).toContain('tell application "Ghostty" to if frontmost then get name of selected tab of front window')
        expect(guarded('iterm2')).toContain('tell application "iTerm" to if frontmost then get name of current session of current window')
      })

      it("sends Terminal's ⌘W only to the target tab", () => {
        const terminal = guarded('terminal')
        const frontTabCheck = terminal.indexOf('\'if custom title of selected tab of front window is not "<TAB>" then return\'')
        expect(frontTabCheck).toBeGreaterThan(-1)
        expect(frontTabCheck).toBeLessThan(terminal.indexOf('keystroke "w"'))
        expect(terminal).toContain('Closing brings the terminal to the front')
        expect(terminal).toContain("count it as a skipped close and don't rerun it this pass")
      })

      it('holds a Warp kill while Warp is frontmost', () => {
        const warp = guarded('warp')
        expect(warp).toContain('lsappinfo info -only bundleid "$(lsappinfo front)"')
        expect(warp.indexOf('HIDIdleTime')).toBeLessThan(warp.indexOf('kill -TERM <pid>'))
      })

      it('leaves remote and unscriptable orchestrators unguarded', () => {
        const remote = orchestratorPrompt(inDev, entries, { ...context('ghostty'), placement: { orchestratorHost: 'Hetzner' } })
        expect(remote).toContain('not reachable from Hetzner')
        expect(remote).not.toContain('HIDIdleTime')
        expect(guarded('hyper')).not.toContain('HIDIdleTime')
      })
    })

    // #106: closing on the done message alone races the agent's lane move.
    it('closes a tab only once its ticket left the lane, and never on an ambiguous title', () => {
      const steered = { ...inDev, orchestratorPrompt: 'Close the tab when the agent says it is done.' }
      for (const generatedPrompt of [prompt, orchestratorPrompt(steered, entries, context('ghostty', 'Ghostty'))]) {
        expect(generatedPrompt).toContain('Close this lane\'s tab only after the ticket query shows the ticket has left the in-dev lane')
        expect(generatedPrompt).toContain('Never close when more than one open tab matches the title.')
      }
    })

    it('guards the close recipe in an override that keeps the terminal token', () => {
      const overridden = { ...inDev, currentAgentOrchestratorPrompt: '{{tickets}} {{ticket_numbers}}\n{{terminal}}' }
      const filled = orchestratorPrompt(overridden, entries, context('ghostty', 'Ghostty'))
      expect(filled).toContain('and its handoff tabs only once the ticket is done; skip any title more than one open tab matches')
    })

    it('gives each lane of one ticket its own tab title, and lists only later lanes as handoff tabs', () => {
      const sameTicket = { number: 14, title: 'Third thing' }
      expect(ticketTabTitle(sameTicket, inDev)).not.toBe(ticketTabTitle(sameTicket, boardLanes[1]))
      const fullAutoEntries = [buildAutoRunLaunch({ ...ticket(14, 'Third thing'), fullAuto: true }, inDev, AGENT_WITHOUT_RESUME, {}, true)]
      const fullAutoPrompt = orchestratorPrompt(inDev, fullAutoEntries, context('ghostty', 'Ghostty'))
      const promptLines = fullAutoPrompt.split('\n')
      const handoffLine = promptLines.find((line) => line.includes('— handoff tabs')) ?? ''
      expect(handoffLine).toContain('14-')
      const handoffTitles = handoffLine.slice(handoffLine.indexOf('handoff tabs'))
      expect(handoffTitles).not.toContain('14-In-Development-Third thing')
    })

    it('watches and closes Warp tabs through their agent session id', () => {
      const warp = orchestratorPrompt(inDev, entries, context('warp', 'Warp'))
      expect(warp).toContain("pgrep -f -- '--(session-id|resume) <SESSION>'")
      expect(warp).toContain('kill -TERM <pid>')
      expect(warp).toContain("json_extract(agent_run_json, '\\''$.sessionId'\\'')")
      expect(warp).toContain(`First thing — id ticket-12 — session ${entries[0].sessionId} — tab `)
      expect(warp).toContain("SELECT number, id, json_extract(agent_run_json, '\\''$.laneId'\\'')")
      expect(warp).not.toContain('by hand')
      expect(warp).not.toContain('osascript')
    })

    it('gives non-Warp ticket lines only the short session suffix and keeps non-UUIDs off Warp ones', () => {
      const ghosttyPrompt = orchestratorPrompt(inDev, entries, context('ghostty', 'Ghostty'))
      expect(ghosttyPrompt).not.toContain(`— session ${entries[0].sessionId}`)
      const forged = [{ ...entries[0], sessionId: "x'; rm -rf ~; '" }]
      expect(orchestratorPrompt(inDev, forged, context('warp', 'Warp'))).not.toContain('— session ')
    })

    it('leaves a Warp ticket with no session id to the user to close by hand', () => {
      const noSession = [{ ...entries[0], sessionId: undefined }]
      const ticketLine = orchestratorPrompt(inDev, noSession, context('warp', 'Warp'))
        .split('\n')
        .find((line) => line.startsWith('  - #12 ')) ?? ''
      expect(ticketLine).toContain('no session id: report its agent as unknown and tell the user to close its tab by hand')
    })

    it('tells the orchestrator to stay open and never close its own tab, in every terminal', () => {
      for (const terminal of [context('warp', 'Warp'), context('ghostty', 'Ghostty')]) {
        const prompt = orchestratorPrompt(inDev, entries, terminal)
        expect(prompt).toContain('Never exit, kill your own process or close your own tab')
        expect(prompt).toContain('Close only ticket and handoff tabs, never your own')
        expect(prompt).not.toMatch(/exit only|kill \$PPID/i)
      }
    })

    it("appends the lane's orchestrator prompt after the generated rules", () => {
      const steered = { ...inDev, orchestratorPrompt: '  Poll every 2 minutes.\n' }
      const withInstructions = orchestratorPrompt(steered, entries, context('ghostty', 'Ghostty'))
      const expectedSection = [
        '- Lane instructions:',
        '  These override the Loop above (e.g. which tabs to close), but never the report-only rule or the rule to close a tab only after its ticket has left this lane.',
        'Poll every 2 minutes.'
      ].join('\n')
      expect(withInstructions).toBe(`${prompt}\n${expectedSection}`)
    })

    it('is unchanged by an empty or whitespace-only orchestrator prompt', () => {
      for (const orchestratorText of ['', '  \n\t ']) {
        const lane = { ...inDev, orchestratorPrompt: orchestratorText }
        expect(orchestratorPrompt(lane, entries, context('ghostty', 'Ghostty'))).toBe(prompt)
      }
    })

    // The file holds a copy of this prompt; if the prompt named the file, every
    // save would differ from the last and append another copy.
    it('leaves the orchestrator and ticket prompts unchanged by an orchestrator markdown file', () => {
      const linked = { ...inDev, orchestratorFilePath: 'SwimlaneAgentPrompt/In-Dev/AgentOrchestratorPrompt.md' }
      const launchContext = context('ghostty', 'Ghostty')
      expect(orchestratorPrompt(linked, entries, launchContext)).toBe(prompt)
      expect(ticketAgentPrompt(ticket(12, 'First thing'), linked)).toBe(ticketAgentPrompt(ticket(12, 'First thing'), inDev))
    })

    it("never puts the orchestrator prompt in a ticket agent's prompt", () => {
      const steered = { ...inDev, orchestratorPrompt: 'Poll every 2 minutes.' }
      const agentPrompt = ticketAgentPrompt(ticket(12, 'First thing'), steered)
      expect(agentPrompt).toBe(ticketAgentPrompt(ticket(12, 'First thing'), inDev))
    })

    it("polls at the lane's rate, every 2 minutes by default", () => {
      expect(prompt).toContain('every 2 minutes (sleep 120)')
      expect(prompt).not.toContain('sleep 60)')
      const slower = orchestratorPrompt({ ...inDev, orchestratorPollMinutes: 5 }, entries, context('ghostty', 'Ghostty'))
      expect(slower).toContain('every 5 minutes (sleep 300)')
    })

    it('falls back to the default for a stored poll that is not whole minutes', () => {
      for (const badMinutes of [0, -3, 1.5, Number.NaN]) {
        const corrupted = { ...inDev, orchestratorPollMinutes: badMinutes }
        expect(orchestratorPrompt(corrupted, entries, context('ghostty', 'Ghostty'))).toContain('every 2 minutes (sleep 120)')
      }
    })
  })

  describe('buildHeadlessOrchestratorLaunch (#238)', () => {
    const launchContext = { ...context(HEADLESS_AUTO_RUN_ID, 'Headless'), projectPath: '/code/app', appDefaultPrompt: CURRENT_ORCHESTRATOR_DEFAULT_PROMPT }
    const orchestratorName = orchestratorSessionName(DEFAULT_AGENT, inDev, launchContext.projectPath)!
    const headlessEntries = [ticket(12, 'First thing')].map((entry) =>
      buildHeadlessAutoRunEntry(entry, inDev, { orchestratorName }, true)
    )
    const launch = buildHeadlessOrchestratorLaunch(
      inDev,
      headlessOrchestratorEntries(headlessEntries),
      { agent: DEFAULT_AGENT, model: 'opus' },
      launchContext,
      'local'
    )

    it('names the headless orchestrator session as its ticket agents address it', () => {
      expect(launch).toMatchObject({ agentId: 'claude-code', model: 'opus', sessionName: orchestratorName, machine: 'local' })
      expect(headlessEntries[0].prompt).toContain(`Your orchestrator is "${orchestratorName}"`)
      expect(headlessEntries[0].prompt).not.toContain('No orchestrator is watching this ticket')
    })

    it('words the headless orchestrator prompt by session and run status, never by tab', () => {
      expect(launch.prompt).toContain('#12 First thing — id ticket-12 — session "12-In-Development" — branch t12-first-thing')
      expect(launch.prompt).toContain("SELECT number, id, lane_id, json_extract(agent_run_json, '\\''$.laneId'\\'')")
      expect(launch.prompt).toContain('Headless run: there are no tabs.')
      expect(launch.prompt).toContain('$.status')
      expect(launch.prompt).toMatchSnapshot()
    })

    it('tells the headless ticket agent to wait for the orchestrator with tool calls', () => {
      expect(headlessEntries[0].sessionName).toBe('12-In-Development')
      expect(headlessEntries[0].prompt).toContain('Never end your turn to wait.')
      expect(headlessEntries[0].prompt).toMatchSnapshot()
    })

    it('keeps a non-blocking prompt for when the orchestrator fails to start', () => {
      const fallbackPrompt = headlessEntries[0].orchestratorFailedPrompt
      expect(fallbackPrompt).toContain(ORCHESTRATOR_FAILED_INSTRUCTION)
      expect(fallbackPrompt).not.toContain(orchestratorName)
      expect(fallbackPrompt).not.toContain('Never end your turn to wait.')
    })
  })

  describe('buildOrchestratorLaunch', () => {
    it('names the orchestrator session exactly as its ticket agents address it (#234)', () => {
      const launchContext = { ...context('ghostty'), projectPath: '/code/app' }
      const orchestratorName = orchestratorSessionName(DEFAULT_AGENT, inDev, launchContext.projectPath)
      const runEntries = [ticket(12, 'First thing')].map((entry) =>
        buildAutoRunLaunch(entry, inDev, DEFAULT_AGENT, { orchestratorName }, true)
      )
      const launch = buildOrchestratorLaunch(inDev, runEntries, DEFAULT_AGENT, launchContext)
      expect(launch.command).toContain(`--name '${orchestratorName}'`)
      expect(runEntries[0].launch.command).toContain(`Your orchestrator is "${orchestratorName}"`)
    })

    it('names no orchestrator when its agent cannot take a session name (#234)', () => {
      const codex = availableAgents({}).find((agent) => agent.id === 'codex')!
      const orchestratorName = orchestratorSessionName(codex, inDev, '/code/app')
      const ticketLaunch = buildAutoRunLaunch(ticket(12, 'First thing'), inDev, DEFAULT_AGENT, { orchestratorName }, true)
      expect(orchestratorName).toBeUndefined()
      expect(ticketLaunch.launch.command).toContain('No orchestrator is watching this ticket')
    })

    it('sends an orchestrator for a one-ticket run', () => {
      const oneTicket = entries.slice(0, 1)
      const launch = buildOrchestratorLaunch(inDev, oneTicket, DEFAULT_AGENT, context('ghostty'))
      expect(launch.command).toContain('#12 First thing')
      expect(launch.command).not.toContain('#13 Second thing')
    })

    it('sends a waiting orchestrator when the lane never polls', () => {
      const neverPolls = { ...inDev, orchestratorPollActive: false, orchestratorPollMinutes: 1 }
      const launch = buildOrchestratorLaunch(neverPolls, entries, DEFAULT_AGENT, context('ghostty'))
      expect(launch.title).toBe("AUTORUN-ORCHESTRATOR-IN-DEVELOPMENT · it's-mine#177f3d")
      expect(launch.command).toContain('do not poll, sleep, loop or schedule wake-ups')
      expect(launch.command).toContain('only when a message from a ticket agent arrives')
      expect(launch.command).not.toContain('sleep 60')
      expect(launch.command).not.toContain('every 1 minutes')
    })

    it('keeps the poll step for a polling lane', () => {
      const polling = { ...inDev, orchestratorPollActive: true, orchestratorPollMinutes: 3 }
      const launch = buildOrchestratorLaunch(polling, entries, DEFAULT_AGENT, context('ghostty'))
      expect(launch.command).toContain('every 3 minutes (sleep 180)')
      expect(launch.command).not.toContain('do not poll')
    })

    it("runs the run's agent with the prompt single-quoted, under the lane's orchestrator title", () => {
      const launch = buildOrchestratorLaunch(inDev, entries, DEFAULT_AGENT, context('ghostty'))
      expect(launch.title).toBe("AUTORUN-ORCHESTRATOR-IN-DEVELOPMENT · it's-mine#177f3d")
      expect(launch.command.startsWith("claude --name 'AUTORUN-ORCHESTRATOR-IN-DEVELOPMENT · it'\\''s-mine#177f3d' '")).toBe(true)
      expect(launch.command).toContain("it'\\''s-mine")
    })
  })

  describe('steppedOrchestratorPoll', () => {
    const off = { ...inDev, orchestratorPollActive: false, orchestratorPollMinutes: 7 }

    it('turns an off lane on at 1 minute, and cannot step below off', () => {
      expect(steppedOrchestratorPoll(off, 1)).toEqual({ orchestratorPollActive: true, orchestratorPollMinutes: 1 })
      expect(steppedOrchestratorPoll(off, -1)).toBeUndefined()
    })

    it('turns the lane off when stepping down from 1, leaving minutes alone', () => {
      const oneMinute = { ...inDev, orchestratorPollActive: true, orchestratorPollMinutes: 1 }
      expect(steppedOrchestratorPoll(oneMinute, -1)).toEqual({ orchestratorPollActive: false })
    })

    it('steps whole minutes by one', () => {
      const fiveMinutes = { ...inDev, orchestratorPollMinutes: 5 }
      expect(steppedOrchestratorPoll(fiveMinutes, -1)).toEqual({ orchestratorPollMinutes: 4 })
      expect(steppedOrchestratorPoll(fiveMinutes, 1)).toEqual({ orchestratorPollMinutes: 6 })
    })

    it('steps a corrupted stored value from the default', () => {
      for (const badMinutes of [0, 1.5]) {
        const corrupted = { ...inDev, orchestratorPollMinutes: badMinutes }
        expect(steppedOrchestratorPoll(corrupted, 1)).toEqual({ orchestratorPollMinutes: 3 })
      }
    })
  })

  describe('machine placement', () => {
    const placements: { name: string; placement: MachinePlacement; facts: string[] }[] = [
      {
        name: 'local orchestrator, remote tickets',
        placement: { ticketHost: 'vps' },
        facts: ['Orchestrator machine: this Mac', 'Ticket agents machine: vps', "Ticket DB (sqlite at the app's path): reachable", 'Ticket agents can message you: no', 'Tab list/close in Ghostty: reachable', 'Ticket agents can write the ticket DB: no']
      },
      {
        name: 'remote orchestrator, local tickets',
        placement: { orchestratorHost: 'vps' },
        facts: ['Orchestrator machine: vps', 'Ticket agents machine: this Mac', "Ticket DB (sqlite at the app's path): not reachable from vps", 'Ticket agents can message you: no', 'Tab list/close in Ghostty: not reachable from vps', 'Ticket agents can write the ticket DB: yes']
      },
      {
        name: 'orchestrator and tickets on the same remote',
        placement: { orchestratorHost: 'vps', ticketHost: 'vps' },
        facts: ['Orchestrator machine: vps', 'Ticket agents machine: vps', "Ticket DB (sqlite at the app's path): not reachable from vps", 'Ticket agents can message you: yes', 'Tab list/close in Ghostty: not reachable from vps', 'Ticket agents can write the ticket DB: no']
      },
      {
        name: 'orchestrator and tickets on two remotes',
        placement: { orchestratorHost: 'box-a', ticketHost: 'box-b' },
        facts: ['Orchestrator machine: box-a', 'Ticket agents machine: box-b', "Ticket DB (sqlite at the app's path): not reachable from box-a", 'Ticket agents can message you: no', 'Tab list/close in Ghostty: not reachable from box-a', 'Ticket agents can write the ticket DB: no']
      }
    ]
    const placedContext = (placement?: MachinePlacement) => ({ ...context('ghostty', 'Ghostty'), placement })
    const IMPERATIVE_VERBS = /\b(move|close|stop|kill|write to|report)\b/i

    it('keeps the built-in Local + Local prompt byte-identical', () => {
      const unplaced = orchestratorPrompt(inDev, entries, context('ghostty', 'Ghostty'))
      expect(orchestratorPrompt(inDev, entries, placedContext({}))).toBe(unplaced)
      expect(orchestratorPrompt(inDev, entries, placedContext({ orchestratorHost: '', ticketHost: '' }))).toBe(unplaced)
      expect(unplaced).not.toContain('Orchestrator machine:')
    })

    it('fills {{machine}} with the Local + Local facts when a saved prompt asks for it', () => {
      const savedLane = { ...inDev, currentAgentOrchestratorPrompt: 'Watch {{tickets}} {{ticket_numbers}}\n{{machine}}' }
      const prompt = orchestratorPrompt(savedLane, entries, placedContext())
      expect(prompt).toContain('Orchestrator machine: this Mac\nTicket agents machine: this Mac')
      expect(prompt).toContain('Ticket agents can message you: yes')
    })

    it('leaves a saved prompt without {{machine}} untouched on Local + Local', () => {
      const savedLane = { ...inDev, currentAgentOrchestratorPrompt: 'Watch {{tickets}} {{ticket_numbers}}' }
      expect(orchestratorPrompt(savedLane, entries, placedContext())).not.toContain('machine:')
    })

    for (const { name, placement, facts } of placements) {
      describe(name, () => {
        const builtInPrompt = orchestratorPrompt(inDev, entries, placedContext(placement))

        it('states each fact as "<fact>: <value>" with no instructions', () => {
          const factLines = placementFacts(placement, 'Ghostty').split('\n')
          expect(factLines).toEqual(facts)
          for (const line of factLines) {
            expect(line).toMatch(/^[^:]+: \S/)
            expect(line.split(': ')[1]).not.toMatch(IMPERATIVE_VERBS)
          }
        })

        it('appends the facts to the app default, which has no {{machine}}', () => {
          expect(withoutProjectIdentity(builtInPrompt).startsWith('- You are the Auto Run orchestrator')).toBe(true)
          expect(builtInPrompt.endsWith(`\n\n${facts.join('\n')}`)).toBe(true)
        })

        it('swaps the ticket query and tab recipes for not-reachable facts only when the orchestrator is remote', () => {
          if (placement.orchestratorHost) {
            expect(builtInPrompt).toContain(`Ticket state: not reachable from ${placement.orchestratorHost}`)
            expect(builtInPrompt).toContain(`Tabs open in Ghostty on the user's Mac: not reachable from ${placement.orchestratorHost}`)
            expect(builtInPrompt).not.toContain('sqlite3 -readonly')
            expect(builtInPrompt).not.toContain('osascript')
          } else {
            expect(builtInPrompt).toContain('sqlite3 -readonly')
            expect(builtInPrompt).toContain('osascript')
          }
          expect(builtInPrompt).toContain('gh pr list --head <branch>')
        })

        it('fills {{machine}} in place in a saved prompt', () => {
          const savedLane = { ...inDev, currentAgentOrchestratorPrompt: 'Top\n{{machine}}\nWatch {{tickets}} {{ticket_numbers}}' }
          const prompt = orchestratorPrompt(savedLane, entries, placedContext(placement))
          expect(withoutProjectIdentity(prompt).startsWith(`Top\n${facts.join('\n')}\nWatch `)).toBe(true)
        })

        it('appends the facts to a saved prompt without {{machine}}, before the lane file context', () => {
          const savedLane = { ...inDev, currentAgentOrchestratorPrompt: 'Watch {{tickets}} ({{ticket_numbers}}) in {{lane_name}}' }
          const additionalContext = { filePath: 'lanes/in-dev.orchestrator.md', content: 'Lane notes' }
          const prompt = orchestratorPrompt(savedLane, entries, { ...placedContext(placement), additionalContext })
          const factsAt = prompt.indexOf(facts.join('\n'))
          expect(factsAt).toBeGreaterThan(prompt.indexOf('in In Development'))
          expect(factsAt).toBeLessThan(prompt.indexOf('Lane notes'))
          expect(prompt).not.toMatch(/\{\{\w+\}\}/)
        })

        it("never hands a remote orchestrator this Mac's database path in a saved prompt", () => {
          const savedLane = { ...inDev, currentAgentOrchestratorPrompt: 'sqlite3 -readonly {{database_path}} {{ticket_numbers}}' }
          const prompt = orchestratorPrompt(savedLane, entries, placedContext(placement))
          const quotedDatabasePath = quotedTrackerDatabasePath()
          if (placement.orchestratorHost) {
            expect(prompt).toContain(`sqlite3 -readonly <ticket DB not reachable from ${placement.orchestratorHost}>`)
            expect(prompt).not.toContain(quotedDatabasePath)
          } else {
            expect(prompt).toContain(quotedDatabasePath)
          }
        })
      })
    }

    it('lists {{machine}} in the Variables tip', () => {
      expect(orchestratorPromptTokenHelp()).toContain('{{machine}}: ')
    })
  })
})
