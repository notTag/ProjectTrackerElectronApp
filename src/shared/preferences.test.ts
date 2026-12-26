import { describe, expect, it } from 'vitest'

import {
  createSeedState,
  type Project999State
} from './projects'
import {
  createDefaultBoardPreferences,
  getBoardPreferences,
  MAX_LANE_WIDTH,
  MIN_LANE_WIDTH,
  setLaneWidth,
  TICKET_CARD_FIELDS,
  TICKET_MODAL_FIELDS,
  toggleCardField,
  toggleFilterControl,
  toggleHiddenLane,
  toggleLaneFilterChip,
  toggleLaneModalField,
  toggleLaneModalFieldInLane,
  toggleModalField,
  type BoardPreferences
} from './preferences'

describe('board preferences', () => {
  const stateWith = (preferences: Partial<BoardPreferences>): Project999State => ({
    ...createSeedState(),
    boardPreferences: { '/repo': preferences as BoardPreferences }
  })

  it('fills in fields missing from preferences saved before they existed', () => {
    const preferences = getBoardPreferences(stateWith({ hiddenLaneIds: ['github-issues'] }), '/repo')
    expect(preferences.hiddenLaneIds).toEqual(['github-issues'])
    expect(preferences.laneWidths).toEqual({})
    expect(preferences.cardFields).toContain('description')
  })

  it('defaults an unknown project to every card field visible and nothing hidden', () => {
    const preferences = getBoardPreferences(createSeedState(), '/never-opened')
    expect(preferences.hiddenLaneIds).toEqual([])
    expect(preferences.cardFields).toHaveLength(TICKET_CARD_FIELDS.length)
  })

  it('shows card fields added since the preferences were saved, keeping ones switched off', () => {
    const savedBeforeTracking = getBoardPreferences(stateWith({ cardFields: ['number', 'branch'] }), '/repo')
    expect(savedBeforeTracking.cardFields).toEqual(['number', 'branch', 'worktree', 'pullRequest', 'version', 'laneTime'])

    const switchedOffAfterTracking = toggleCardField(savedBeforeTracking, 'worktree')
    const reread = getBoardPreferences(stateWith(switchedOffAfterTracking), '/repo')
    expect(reread.cardFields).not.toContain('worktree')
    expect(reread.cardFields).toContain('pullRequest')
  })

  it('shows the version field on preferences saved before it shipped', () => {
    const savedBeforeVersion = stateWith({
      cardFields: ['number'],
      knownCardFields: ['number', 'description', 'assignee', 'labels', 'checklist', 'branch', 'worktree', 'pullRequest']
    })
    expect(getBoardPreferences(savedBeforeVersion, '/repo').cardFields).toEqual(['number', 'version', 'laneTime'])
  })

  it('shows the time in lane field on preferences saved before it shipped', () => {
    const savedBeforeLaneTime = stateWith({
      cardFields: ['number'],
      knownCardFields: ['number', 'description', 'assignee', 'labels', 'checklist', 'branch', 'worktree', 'pullRequest', 'version']
    })
    expect(getBoardPreferences(savedBeforeLaneTime, '/repo').cardFields).toEqual(['number', 'laneTime'])
  })

  it('toggles the card time in lane and the modal time in lanes independently', () => {
    const cardOff = toggleCardField(createDefaultBoardPreferences(), 'laneTime')
    expect(cardOff.cardFields).not.toContain('laneTime')
    expect(cardOff.hiddenModalFields).toContain('laneTimes')

    const modalOn = toggleModalField(createDefaultBoardPreferences(), 'laneTimes')
    expect(modalOn.hiddenModalFields).not.toContain('laneTimes')
    expect(modalOn.cardFields).toContain('laneTime')
  })

  it('hides the modal time in lanes by default, once, on boards saved before it was', () => {
    expect(createDefaultBoardPreferences().hiddenModalFields).toEqual(['laneTimes'])
    const savedBefore = getBoardPreferences(stateWith({ hiddenModalFields: ['labels'] }), '/repo')
    expect(savedBefore.hiddenModalFields).toEqual(['labels', 'laneTimes'])
    const shownAgain = toggleModalField(savedBefore, 'laneTimes')
    expect(getBoardPreferences(stateWith(shownAgain), '/repo').hiddenModalFields).toEqual(['labels'])
  })

  it('labels the checklist fields as action items', () => {
    const modalLabel = TICKET_MODAL_FIELDS.find((field) => field.id === 'checklist')?.label
    const cardLabel = TICKET_CARD_FIELDS.find((field) => field.id === 'checklist')?.label
    expect(modalLabel).toBe('Action Item List')
    expect(cardLabel).toBe('Action Item progress')
  })

  it('toggles a lane out of view and back', () => {
    const hidden = toggleHiddenLane(createDefaultBoardPreferences(), 'github-issues')
    expect(hidden.hiddenLaneIds).toEqual(['github-issues'])
    expect(toggleHiddenLane(hidden, 'github-issues').hiddenLaneIds).toEqual([])
  })

  it('starts with no lane chips, on new boards and on preferences saved before they existed', () => {
    expect(createDefaultBoardPreferences().laneFilterChipIds).toEqual([])
    expect(getBoardPreferences(stateWith({ hiddenLaneIds: ['prd'] }), '/repo').laneFilterChipIds).toEqual([])
  })

  it('adds and removes a lane chip without changing which columns are hidden', () => {
    const original = toggleHiddenLane(createDefaultBoardPreferences(), 'prd')
    const added = toggleLaneFilterChip(original, 'prd')
    expect(added.laneFilterChipIds).toEqual(['prd'])
    expect(added.hiddenLaneIds).toEqual(['prd'])

    const removed = toggleLaneFilterChip(added, 'prd')
    expect(removed.laneFilterChipIds).toEqual([])
    expect(removed.hiddenLaneIds).toEqual(['prd'])
  })

  it('toggles a card field off without touching the others', () => {
    const preferences = toggleCardField(createDefaultBoardPreferences(), 'description')
    expect(preferences.cardFields).not.toContain('description')
    expect(preferences.cardFields).toContain('number')
  })

  it('reads preferences saved before modal fields could be hidden with only the default-hidden ones hidden', () => {
    const savedBeforeModalFields = getBoardPreferences(stateWith({ hiddenLaneIds: [] }), '/repo')
    expect(savedBeforeModalFields.hiddenModalFields).toEqual(['laneTimes'])
  })

  it('hides a modal field and shows it again', () => {
    const original = createDefaultBoardPreferences()
    const hidden = toggleModalField(original, 'labels')
    expect(hidden.hiddenModalFields).toEqual(['laneTimes', 'labels'])
    expect(toggleModalField(hidden, 'labels').hiddenModalFields).toEqual(original.hiddenModalFields)
  })

  it('reads preferences saved before lane settings fields could be hidden as all shown', () => {
    const savedBeforeLaneFields = getBoardPreferences(stateWith({ hiddenLaneIds: [] }), '/repo')
    expect(savedBeforeLaneFields.hiddenLaneModalFields).toEqual([])
    expect(savedBeforeLaneFields.hiddenLaneModalFieldsByLane).toEqual({})
  })

  it('hides a filter bar control and shows it again', () => {
    const original = createDefaultBoardPreferences()
    const hidden = toggleFilterControl(original, 'lanes')
    expect(hidden.hiddenFilterControls).toEqual(['mine', 'lanes'])
    expect(toggleFilterControl(hidden, 'lanes').hiddenFilterControls).toEqual(['mine'])
  })

  it('hides the Assigned to me filter by default', () => {
    expect(createDefaultBoardPreferences().hiddenFilterControls).toEqual(['mine'])
    expect(getBoardPreferences(stateWith({}), '/other-repo').hiddenFilterControls).toEqual(['mine'])
  })

  it('reads preferences saved before filter controls could be hidden with only Assigned to me hidden', () => {
    const savedBeforeFilterControls = getBoardPreferences(stateWith({ hiddenLaneIds: [] }), '/repo')
    expect(savedBeforeFilterControls.hiddenFilterControls).toEqual(['mine'])
  })

  it('hides Assigned to me once on preferences saved before it was hidden by default', () => {
    const legacy = getBoardPreferences(stateWith({ hiddenFilterControls: ['noStatus'] }), '/repo')
    expect(legacy.hiddenFilterControls).toEqual(['noStatus', 'mine'])
    expect(legacy.knownFilterControls).toContain('mine')
  })

  it('keeps Assigned to me shown after the user turns it back on', () => {
    const legacy = getBoardPreferences(stateWith({ hiddenFilterControls: [] }), '/repo')
    const reshown = toggleFilterControl(legacy, 'mine')
    const reloaded = getBoardPreferences(stateWith(reshown), '/repo')
    expect(reloaded.hiddenFilterControls).toEqual([])
  })

  it('hides a lane settings field on the whole board and shows it again', () => {
    const original = createDefaultBoardPreferences()
    const hidden = toggleLaneModalField(original, 'output')
    expect(hidden.hiddenLaneModalFields).toEqual(['output'])
    expect(toggleLaneModalField(hidden, 'output').hiddenLaneModalFields).toEqual([])
  })

  it('hides a lane settings field in one lane only and shows it again', () => {
    const original = createDefaultBoardPreferences()
    const hiddenInIdea = toggleLaneModalFieldInLane(original, 'idea', 'agentPrompt')
    const alsoHiddenInDone = toggleLaneModalFieldInLane(hiddenInIdea, 'done', 'nextLane')
    expect(alsoHiddenInDone.hiddenLaneModalFieldsByLane).toEqual({ idea: ['agentPrompt'], done: ['nextLane'] })
    expect(alsoHiddenInDone.hiddenLaneModalFields).toEqual([])

    const shownAgainInIdea = toggleLaneModalFieldInLane(alsoHiddenInDone, 'idea', 'agentPrompt')
    expect(shownAgainInIdea.hiddenLaneModalFieldsByLane).toEqual({ idea: [], done: ['nextLane'] })
  })

  it('clamps a lane width dragged past either limit', () => {
    expect(setLaneWidth(createDefaultBoardPreferences(), 'idea', 10).laneWidths.idea).toBe(MIN_LANE_WIDTH)
    expect(setLaneWidth(createDefaultBoardPreferences(), 'idea', 9999).laneWidths.idea).toBe(MAX_LANE_WIDTH)
    expect(setLaneWidth(createDefaultBoardPreferences(), 'idea', 320.4).laneWidths.idea).toBe(320)
  })
})
