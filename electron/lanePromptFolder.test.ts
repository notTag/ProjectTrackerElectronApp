import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { createSeedState, type SwimLane } from '../src/shared/projectTypes.js'
import { promptFolderStatus, trashPromptFolder } from './lanePromptFolder.js'
import { StateRepository } from './storage/stateRepository.js'

const createdRoots: string[] = []

afterEach(() => {
  for (const root of createdRoots.splice(0)) rmSync(root, { recursive: true, force: true })
})

const lane = (id: string, name: string, fields: Partial<SwimLane> = {}): SwimLane => ({
  id,
  name,
  agentPrompt: '',
  agentFilePath: '',
  ...fields
})

const setUp = (lanes: SwimLane[]) => {
  const root = mkdtempSync(path.join(tmpdir(), 'lane-prompt-folder-test-'))
  createdRoots.push(root)
  const projectPath = path.join(root, 'project')
  const seed = createSeedState()
  const repository = new StateRepository(path.join(root, 'userData'))
  repository.saveState({
    ...seed,
    scanDirectories: [root],
    snapshot: { ...seed.snapshot, projects: [{ ...seed.snapshot.projects[0], path: projectPath, name: 'Project' }] },
    boards: { [projectPath]: { lanes, tickets: [] } }
  })
  const promptFolder = (folderName: string) => {
    const folderPath = path.join(projectPath, 'SwimlaneAgentPrompt', folderName)
    mkdirSync(folderPath, { recursive: true })
    return folderPath
  }
  const trashItem = vi.fn(async () => undefined)
  return { repository, projectPath, promptFolder, trashItem }
}

describe('trashPromptFolder', () => {
  it('trashes only the lane default folder', async () => {
    const { repository, projectPath, promptFolder, trashItem } = setUp([lane('review', 'In Review'), lane('idea', 'Idea')])
    const reviewFolder = promptFolder('In-Review')
    promptFolder('Idea')
    repository.deleteSwimLane(projectPath, 'review')

    await trashPromptFolder(repository, projectPath, 'In Review', trashItem)

    expect(trashItem).toHaveBeenCalledExactlyOnceWith(reviewFolder)
  })

  it('refuses a folder another live lane resolves to', async () => {
    const { repository, projectPath, promptFolder, trashItem } = setUp([lane('review', 'In Review'), lane('qa', 'In-Review')])
    promptFolder('In-Review')

    expect(promptFolderStatus(repository, projectPath, 'In Review', 'review').sharedWith).toEqual({
      kind: 'lane',
      name: 'In-Review'
    })
    repository.deleteSwimLane(projectPath, 'review')
    await expect(trashPromptFolder(repository, projectPath, 'In Review', trashItem)).rejects.toThrow('lane In-Review')
    expect(trashItem).not.toHaveBeenCalled()
  })

  it('refuses a folder holding another lane custom prompt file', async () => {
    const customPath = 'SwimlaneAgentPrompt/In-Review/notes.md'
    const { repository, projectPath, promptFolder, trashItem } = setUp([
      lane('review', 'In Review'),
      lane('qa', 'QA', { orchestratorFilePath: customPath })
    ])
    promptFolder('In-Review')
    repository.deleteSwimLane(projectPath, 'review')

    await expect(trashPromptFolder(repository, projectPath, 'In Review', trashItem)).rejects.toThrow('lane QA')
    expect(trashItem).not.toHaveBeenCalled()
  })

  it('refuses a folder another workflow still uses', async () => {
    const { repository, projectPath, promptFolder, trashItem } = setUp([lane('review', 'In Review')])
    promptFolder('In-Review')
    repository.cloneWorkflow(projectPath, 'Copy')

    expect(promptFolderStatus(repository, projectPath, 'In Review', 'review').sharedWith?.kind).toBe('workflow')
    repository.deleteSwimLane(projectPath, 'review')
    await expect(trashPromptFolder(repository, projectPath, 'In Review', trashItem)).rejects.toThrow('still used by workflow')
    expect(trashItem).not.toHaveBeenCalled()
  })

  it('refuses a folder an inactive workflow lane points into by custom path, any case', async () => {
    const customPath = 'swimlaneagentprompt/in-review/notes.md'
    const { repository, projectPath, promptFolder, trashItem } = setUp([lane('qa', 'QA', { agentFilePath: customPath })])
    promptFolder('In-Review')
    repository.cloneWorkflow(projectPath, 'Copy')
    repository.deleteSwimLane(projectPath, 'qa')

    await expect(trashPromptFolder(repository, projectPath, 'In Review', trashItem)).rejects.toThrow('still used by workflow')
    expect(trashItem).not.toHaveBeenCalled()
  })

  it('keeps a traversal lane name inside SwimlaneAgentPrompt', async () => {
    const { repository, projectPath, promptFolder, trashItem } = setUp([lane('idea', 'Idea')])
    const sanitizedFolder = promptFolder('etc')

    await trashPromptFolder(repository, projectPath, '../../etc', trashItem)

    expect(trashItem).toHaveBeenCalledExactlyOnceWith(sanitizedFolder)
  })

  it('refuses a missing folder', async () => {
    const { repository, projectPath, trashItem } = setUp([lane('idea', 'Idea')])

    expect(promptFolderStatus(repository, projectPath, 'Gone').exists).toBe(false)
    await expect(trashPromptFolder(repository, projectPath, 'Gone', trashItem)).rejects.toThrow("doesn't exist")
    expect(trashItem).not.toHaveBeenCalled()
  })
})
