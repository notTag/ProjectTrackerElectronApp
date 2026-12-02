import type { SwimLane, Ticket } from './tickets.js'

export interface SavedMachine {
  id: string
  name: string
  host: string
  user?: string
  port?: number
  keyPath?: string
}

export type RemoteRepoPaths = Record<string, Record<string, string>>

export interface MachineSettings {
  machines: SavedMachine[]
  sshConfigPath: string
  configHosts: string[]
  remoteRepoPaths: RemoteRepoPaths
}

export interface MachineTestResult {
  ok: boolean
  message: string
}

export const LOCAL_MACHINE = ''
export const FORCE_LOCAL_MACHINE = 'local'
export const SAVED_MACHINE_PREFIX = 'saved:'

export const savedMachineRef = (machineId: string) => `${SAVED_MACHINE_PREFIX}${machineId}`

export const savedMachineIdOf = (machineRef: string): string | undefined =>
  machineRef.startsWith(SAVED_MACHINE_PREFIX) ? machineRef.slice(SAVED_MACHINE_PREFIX.length) : undefined

const asRemoteRef = (machineRef: string | undefined) =>
  !machineRef || machineRef === FORCE_LOCAL_MACHINE ? LOCAL_MACHINE : machineRef

export const effectiveMachine = (
  ticket: Pick<Ticket, 'machine'>,
  lane: Pick<SwimLane, 'autoRunHost'> | undefined
): string => {
  if (ticket.machine) return asRemoteRef(ticket.machine)
  return asRemoteRef(lane?.autoRunHost)
}

export const isRemoteMachine = (machineRef: string) => asRemoteRef(machineRef) !== LOCAL_MACHINE

export const savedMachineOf = (settings: MachineSettings, machineRef: string): SavedMachine | undefined => {
  const machineId = savedMachineIdOf(machineRef)
  return settings.machines.find((machine) => machine.id === machineId)
}

export const isKnownMachine = (settings: MachineSettings, machineRef: string): boolean => {
  if (!isRemoteMachine(machineRef)) return true
  if (savedMachineIdOf(machineRef) !== undefined) return savedMachineOf(settings, machineRef) !== undefined
  return settings.configHosts.includes(machineRef)
}

export const machineLabel = (settings: MachineSettings, machineRef: string): string => {
  if (!isRemoteMachine(machineRef)) return 'Local'
  const savedMachine = savedMachineOf(settings, machineRef)
  if (savedMachine) return savedMachine.name
  const isSavedRef = savedMachineIdOf(machineRef) !== undefined
  const knownLabel = isSavedRef ? 'Removed machine' : machineRef
  return isKnownMachine(settings, machineRef) ? knownLabel : `${knownLabel} (missing)`
}

export interface MachineOption {
  ref: string
  label: string
}

export const remoteMachineOptions = (settings: MachineSettings): MachineOption[] => {
  const savedOptions = settings.machines.map((machine) => ({ ref: savedMachineRef(machine.id), label: machine.name }))
  const configOptions = settings.configHosts.map((alias) => ({ ref: alias, label: alias }))
  return [...savedOptions, ...configOptions]
}

export const defaultRemoteRepoPath = (projectPath: string) => {
  const repositoryName = projectPath.split('/').filter(Boolean).pop() ?? ''
  return `~/projects/${repositoryName}`
}

export const remoteRepoPathOf = (settings: MachineSettings, projectPath: string, machineRef: string): string =>
  settings.remoteRepoPaths[projectPath]?.[machineRef] ?? defaultRemoteRepoPath(projectPath)

export const unknownMachineError = (machineRef: string) => `Unknown machine: ${machineRef}`

export const missingRemotePathError = (label: string) => `Set the remote repo path for ${label}.`

export interface RemoteTarget {
  machine: string
  remotePath?: string
}
