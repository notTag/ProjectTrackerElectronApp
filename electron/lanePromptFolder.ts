import { existsSync } from 'node:fs'
import path from 'node:path'

import type { LanePromptFolderStatus, LanePromptFolderUser } from '../src/shared/bridgeApi.js'
import { SWIMLANE_PROMPT_DIRECTORY, laneFolderName, type SwimLane } from '../src/shared/projectTypes.js'
import { defaultLaneFolderPath } from './agentMarkdown.js'
import type { StateRepository } from './storage/stateRepository.js'

export type TrashItem = (targetPath: string) => Promise<void>

const sameFolderName = (first: string, second: string) =>
  laneFolderName(first).toLowerCase() === laneFolderName(second).toLowerCase()

const isInsideFolder = (folderPath: string, filePath: string) => {
  const relativePath = path.relative(folderPath, filePath)
  return relativePath !== '' && !relativePath.startsWith('..') && !path.isAbsolute(relativePath)
}

const customPromptPaths = (projectPath: string, lane: SwimLane) =>
  [lane.agentFilePath, lane.orchestratorFilePath ?? '']
    .map((filePath) => filePath.trim())
    .filter(Boolean)
    .map((filePath) => path.resolve(projectPath, filePath))

const liveLaneUsingFolder = (
  lanes: SwimLane[],
  projectPath: string,
  laneName: string,
  folderPath: string
): SwimLane | undefined =>
  lanes.find(
    (lane) =>
      sameFolderName(lane.name, laneName) ||
      customPromptPaths(projectPath, lane).some((filePath) => isInsideFolder(folderPath, filePath))
  )

const folderUser = (
  repository: StateRepository,
  projectPath: string,
  laneName: string,
  folderPath: string,
  deletedLaneId?: string
): LanePromptFolderUser | undefined => {
  const board = repository.getState().boards?.[projectPath]
  const otherLiveLanes = [...(board?.lanes ?? []), ...(board?.unassignedLane ? [board.unassignedLane] : [])].filter(
    (lane) => lane.id !== deletedLaneId
  )
  const liveLane = liveLaneUsingFolder(otherLiveLanes, projectPath, laneName, folderPath)
  if (liveLane) return { kind: 'lane', name: liveLane.name }

  const inactiveWorkflows = repository
    .workflowSummaries(projectPath)
    .filter((workflow) => workflow.id !== board?.activeWorkflowId)
  const workflow = inactiveWorkflows.find((candidate) =>
    candidate.lanes.some((lane) => sameFolderName(lane.name, laneName))
  )
  return workflow ? { kind: 'workflow', name: workflow.name } : undefined
}

const assertDirectlyUnderPromptDirectory = (projectPath: string, folderPath: string) => {
  const promptDirectory = path.join(path.resolve(projectPath), SWIMLANE_PROMPT_DIRECTORY)
  if (path.dirname(folderPath) !== promptDirectory) throw new Error('Prompt folder is outside SwimlaneAgentPrompt/.')
}

const inspectPromptFolder = (
  repository: StateRepository,
  projectPath: string,
  laneName: string,
  deletedLaneId?: string
) => {
  const folderPath = defaultLaneFolderPath(projectPath, laneName)
  assertDirectlyUnderPromptDirectory(projectPath, folderPath)
  const status: LanePromptFolderStatus = {
    folder: `${SWIMLANE_PROMPT_DIRECTORY}/${laneFolderName(laneName)}/`,
    exists: existsSync(folderPath),
    sharedWith: folderUser(repository, projectPath, laneName, folderPath, deletedLaneId)
  }
  return { folderPath, status }
}

export const promptFolderStatus = (
  repository: StateRepository,
  projectPath: string,
  laneName: string,
  deletedLaneId?: string
): LanePromptFolderStatus => inspectPromptFolder(repository, projectPath, laneName, deletedLaneId).status

export const trashPromptFolder = async (
  repository: StateRepository,
  projectPath: string,
  laneName: string,
  trashItem: TrashItem
): Promise<void> => {
  const { folderPath, status } = inspectPromptFolder(repository, projectPath, laneName)
  if (!status.exists) throw new Error(`${status.folder} doesn't exist.`)
  if (status.sharedWith) {
    throw new Error(`${status.folder} is still used by ${status.sharedWith.kind} ${status.sharedWith.name}.`)
  }
  await trashItem(folderPath)
}
