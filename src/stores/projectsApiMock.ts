import { vi } from 'vitest'

import { GITHUB_UNREACHABLE_MESSAGE, type MachineSettings, type ScanProgress } from '@/shared/projectTypes'

export const api = {
  getProjectState: vi.fn(),
  refreshProjectState: vi.fn(),
  saveProjectState: vi.fn(),
  scanProjectDirectories: vi.fn(),
  onScanProgress: vi.fn((_callback: (progress: ScanProgress) => void) => () => undefined),
  cancelScan: vi.fn(async () => undefined),
  createTicket: vi.fn(),
  updateTicket: vi.fn(),
  deleteTicket: vi.fn(),
  createLane: vi.fn(),
  updateLane: vi.fn(),
  reorderLanes: vi.fn(),
  deleteLane: vi.fn(),
  updateProject: vi.fn(),
  autoRunLane: vi.fn(),
  openProjectIn: vi.fn(),
  listMachines: vi.fn(async (): Promise<MachineSettings> => ({ machines: [], sshConfigPath: '', configHosts: [], remoteRepoPaths: {} })),
  testMachine: vi.fn(async () => ({ ok: true, message: 'Connected.' })),
  setRemoteRepoPath: vi.fn(async (): Promise<MachineSettings> => ({ machines: [], sshConfigPath: '', configHosts: [], remoteRepoPaths: {} })),
  runTicketAgent: vi.fn(),
  activeSpaceId: vi.fn(async (): Promise<number | null> => null),
  startBackgroundAgent: vi.fn(),
  stopBackgroundAgent: vi.fn(),
  killTicketAgentRun: vi.fn(),
  runningBackgroundAgents: vi.fn(async (): Promise<string[]> => []),
  prepareTicketWorktrees: vi.fn(),
  fetchProjectGithubIssues: vi.fn(),
  fetchTicketPullRequest: vi.fn(),
  appStartedAt: vi.fn(async () => '2026-01-02T12:00:00.000Z'),
  getDatabasePath: vi.fn(async () => '/tmp/x y/project999.sqlite'),
  terminalTabsAlive: vi.fn(),
  readLaneMarkdownContext: vi.fn(),
  ensureLaneMarkdownFiles: vi.fn(),
  activateWorkflow: vi.fn(),
  addLaneFromStore: vi.fn(),
  listLaneStore: vi.fn(async () => []),
  createEmptyWorkflow: vi.fn(),
  cloneWorkflow: vi.fn(),
  publishWorkflow: vi.fn(),
  listWorkflowStore: vi.fn(),
  workflowSummaries: vi.fn(),
  updateLeadOrchestratorSettings: vi.fn()
}

export const offlineError = new Error(
  `Error invoking remote method 'project:fetch-github-issues': Error: ${GITHUB_UNREACHABLE_MESSAGE}`
)

vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined })
