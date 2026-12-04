import { describe, expect, it } from 'vitest'

import {
  createSeedState,
  type ProjectTrackerState
} from './projects'
import {
  createDefaultBoardPreferences,
  getBoardPreferences,
  MAX_LANE_WIDTH,
  MIN_LANE_WIDTH,
  setLaneWidth,
  TICKET_CARD_FIELDS,
  toggleCardField,
  toggleFilterControl,
  toggleHiddenLane,
  toggleLaneModalField,
  toggleLaneModalFieldInLane,
  toggleModalField,
  type BoardPreferences
} from './preferences'

describe('board preferences', () => {
  const stateWith = (preferences: Partial<BoardPreferences>): ProjectTrackerState => ({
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
    expect(cardOff.hiddenModalFields).not.toContain('laneTimes')

    const modalOff = toggleModalField(createDefaultBoardPreferences(), 'laneTimes')
    expect(modalOff.hiddenModalFields).toContain('laneTimes')
    expect(modalOff.cardFields).toContain('laneTime')
  })

  it('toggles a lane out of view and back', () => {
    const hidden = toggleHiddenLane(createDefaultBoardPreferences(), 'github-issues')
    expect(hidden.hiddenLaneIds).toEqual(['github-issues'])
    expect(toggleHiddenLane(hidden, 'github-issues').hiddenLaneIds).toEqual([])
  })

  it('toggles a card field off without touching the others', () => {
    const preferences = toggleCardField(createDefaultBoardPreferences(), 'description')
    expect(preferences.cardFields).not.toContain('description')
    expect(preferences.cardFields).toContain('number')
  })

  it('reads preferences saved before modal fields could be hidden as all shown', () => {
    const savedBeforeModalFields = getBoardPreferences(stateWith({ hiddenLaneIds: [] }), '/repo')
    expect(savedBeforeModalFields.hiddenModalFields).toEqual([])
  })

  it('hides a modal field and shows it again', () => {
    const original = createDefaultBoardPreferences()
    const hidden = toggleModalField(original, 'labels')
    expect(hidden.hiddenModalFields).toEqual(['labels'])
    expect(toggleModalField(hidden, 'labels').hiddenModalFields).toEqual(original.hiddenModalFields)
  })

  it('reads preferences saved before lane settings fields could be hidden as all shown', () => {
    const savedBeforeLaneFields = getBoardPreferences(stateWith({ hiddenLaneIds: [] }), '/repo')
    expect(savedBeforeLaneFields.hiddenLaneModalFields).toEqual([])
    expect(savedBeforeLaneFields.hiddenLaneModalFieldsByLane).toEqual({})
  })

  it('hides a filter bar control and shows it again', () => {
    const original = createDefaultBoardPreferences()
    const hidden = toggleFilterControl(original, 'mine')
    expect(hidden.hiddenFilterControls).toEqual(['mine'])
    expect(toggleFilterControl(hidden, 'mine').hiddenFilterControls).toEqual([])
  })

  it('reads preferences saved before filter controls could be hidden as all shown', () => {
    const savedBeforeFilterControls = getBoardPreferences(stateWith({ hiddenLaneIds: [] }), '/repo')
    expect(savedBeforeFilterControls.hiddenFilterControls).toEqual([])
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
