import { randomUUID } from 'node:crypto'
import os from 'node:os'
import path from 'node:path'

import {
  isRemoteMachine,
  missingRemotePathError,
  savedMachineIdOf,
  unknownMachineError,
  type MachineSettings,
  type RemoteRepoPaths,
  type SavedMachine
} from '../src/shared/machines.js'
import type { ProjectTrackerState } from '../src/shared/projectTypes.js'
import { assertRemoteRepoPath, isSafeHostAlias, listSshConfigHosts, listSshHosts, type SshMachine } from './sshHosts.js'
import { SETTING_MACHINES, SETTING_REMOTE_REPO_PATHS, SETTING_SSH_CONFIG_PATH } from './storage/schema.js'

const MACHINE_NAME_MAX_LENGTH = 64
const MAX_PORT = 65535
const CONTROL_CHARACTERS = /\p{Cc}/u
const HOST_PATTERN = /^[A-Za-z0-9._:-]+$/
const USER_PATTERN = /^[A-Za-z0-9._-]+$/

export interface SettingsStore {
  readSetting: (key: string) => string | undefined
  setSetting: (key: string, value: string) => void
  getState: () => ProjectTrackerState
}

export type ConfigHostLister = (sshConfigPath: string) => string[]

const isOptionLike = (value: string) => value.startsWith('-')

const optionalText = (value: unknown): string | undefined => {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string') throw new Error('Invalid machine field.')
  const trimmedValue = value.trim()
  return trimmedValue === '' ? undefined : trimmedValue
}

const assertMatches = (value: string, pattern: RegExp, fieldName: string) => {
  if (isOptionLike(value) || !pattern.test(value)) throw new Error(`Invalid machine ${fieldName}: ${value}`)
  return value
}

export const assertLocalFilePath = (value: string, fieldName: string): string => {
  const isAnchored = value.startsWith('/') || value.startsWith('~/')
  if (!isAnchored || CONTROL_CHARACTERS.test(value)) throw new Error(`Invalid ${fieldName}: use an absolute or ~/ path.`)
  return value
}

const assertPort = (value: unknown): number | undefined => {
  if (value === undefined || value === null || value === '') return undefined
  const port = Number(value)
  const isValidPort = Number.isInteger(port) && port >= 1 && port <= MAX_PORT
  if (!isValidPort) throw new Error(`Invalid machine port: ${String(value)}`)
  return port
}

const assertMachineName = (value: unknown, otherMachines: SavedMachine[]): string => {
  const name = optionalText(value)
  const isValidName = name !== undefined && name.length <= MACHINE_NAME_MAX_LENGTH && !CONTROL_CHARACTERS.test(name)
  if (!isValidName) throw new Error('A machine needs a name of 1-64 characters.')
  const lowerCaseName = name.toLowerCase()
  const nameTaken = otherMachines.some((machine) => machine.name.toLowerCase() === lowerCaseName)
  if (nameTaken) throw new Error(`A machine named ${name} already exists.`)
  return name
}

export const assertSavedMachine = (candidate: unknown, savedMachines: SavedMachine[]): SavedMachine => {
  if (typeof candidate !== 'object' || candidate === null) throw new Error('Invalid machine.')
  const fields = candidate as Record<string, unknown>
  const id = optionalText(fields.id) ?? randomUUID()
  const otherMachines = savedMachines.filter((machine) => machine.id !== id)
  const name = assertMachineName(fields.name, otherMachines)
  const host = optionalText(fields.host)
  if (host === undefined) throw new Error('A machine needs a host.')
  const user = optionalText(fields.user)
  const keyPath = optionalText(fields.keyPath)
  return {
    id,
    name,
    host: assertMatches(host, HOST_PATTERN, 'host'),
    user: user === undefined ? undefined : assertMatches(user, USER_PATTERN, 'user'),
    port: assertPort(fields.port),
    keyPath: keyPath === undefined ? undefined : assertLocalFilePath(keyPath, 'key file path')
  }
}

export const expandHomePath = (filePath: string) =>
  filePath.startsWith('~/') ? path.join(os.homedir(), filePath.slice(2)) : filePath

export const savedMachineSshArgs = (machine: SavedMachine): string[] => {
  const portArgs = machine.port === undefined ? [] : ['-p', String(machine.port)]
  const keyArgs = machine.keyPath === undefined ? [] : ['-i', expandHomePath(machine.keyPath), '-o', 'IdentitiesOnly=yes']
  const destination = machine.user === undefined ? machine.host : `${machine.user}@${machine.host}`
  return [...portArgs, ...keyArgs, destination]
}

export const resolveMachine = (machineRef: unknown, settings: MachineSettings): SshMachine => {
  const isRemoteRef = typeof machineRef === 'string' && isRemoteMachine(machineRef)
  if (!isRemoteRef) throw new Error(unknownMachineError(String(machineRef)))
  const savedMachineId = savedMachineIdOf(machineRef)
  if (savedMachineId !== undefined) {
    const savedMachine = settings.machines.find((machine) => machine.id === savedMachineId)
    if (!savedMachine) throw new Error(unknownMachineError(machineRef))
    return { label: savedMachine.name, sshArgs: savedMachineSshArgs(savedMachine) }
  }
  const isListedAlias = isSafeHostAlias(machineRef) && settings.configHosts.includes(machineRef)
  if (!isListedAlias) throw new Error(unknownMachineError(machineRef))
  const configArgs = settings.sshConfigPath ? ['-F', expandHomePath(settings.sshConfigPath)] : []
  return { label: machineRef, sshArgs: [...configArgs, machineRef] }
}

export const resolveRemoteRun = (machineRef: unknown, remotePath: unknown, settings: MachineSettings) => {
  const machine = resolveMachine(machineRef, settings)
  const hasPath = typeof remotePath === 'string' && remotePath.trim() !== ''
  if (!hasPath) throw new Error(missingRemotePathError(machine.label))
  return { machine, path: assertRemoteRepoPath(remotePath.trim()) }
}

const parseJsonSetting = <T>(text: string | undefined, fallback: T): T => {
  if (text === undefined) return fallback
  try {
    return JSON.parse(text) as T
  } catch {
    return fallback
  }
}

export const remotePathsFromLanes = (state: ProjectTrackerState): RemoteRepoPaths => {
  const remoteRepoPaths: RemoteRepoPaths = {}
  for (const [projectPath, board] of Object.entries(state.boards ?? {})) {
    for (const lane of board.lanes) {
      if (!lane.autoRunRemotePaths) continue
      remoteRepoPaths[projectPath] = { ...remoteRepoPaths[projectPath], ...lane.autoRunRemotePaths }
    }
  }
  return remoteRepoPaths
}

const storedRemoteRepoPaths = (store: SettingsStore): RemoteRepoPaths => {
  const storedPaths = store.readSetting(SETTING_REMOTE_REPO_PATHS)
  if (storedPaths !== undefined) return parseJsonSetting<RemoteRepoPaths>(storedPaths, {})
  const carriedOverPaths = remotePathsFromLanes(store.getState())
  store.setSetting(SETTING_REMOTE_REPO_PATHS, JSON.stringify(carriedOverPaths))
  return carriedOverPaths
}

export const defaultConfigHostLister: ConfigHostLister = (sshConfigPath) =>
  sshConfigPath ? listSshConfigHosts(expandHomePath(sshConfigPath)) : listSshHosts()

export const readMachineSettings = (store: SettingsStore, listConfigHosts = defaultConfigHostLister): MachineSettings => {
  const sshConfigPath = store.readSetting(SETTING_SSH_CONFIG_PATH) ?? ''
  return {
    machines: parseJsonSetting<SavedMachine[]>(store.readSetting(SETTING_MACHINES), []),
    sshConfigPath,
    configHosts: listConfigHosts(sshConfigPath),
    remoteRepoPaths: storedRemoteRepoPaths(store)
  }
}

export const saveMachine = (store: SettingsStore, candidate: unknown, listConfigHosts = defaultConfigHostLister) => {
  const { machines } = readMachineSettings(store, listConfigHosts)
  const machine = assertSavedMachine(candidate, machines)
  const isEdit = machines.some((savedMachine) => savedMachine.id === machine.id)
  const updatedMachines = isEdit
    ? machines.map((savedMachine) => (savedMachine.id === machine.id ? machine : savedMachine))
    : [...machines, machine]
  store.setSetting(SETTING_MACHINES, JSON.stringify(updatedMachines))
  return readMachineSettings(store, listConfigHosts)
}

export const removeMachine = (store: SettingsStore, machineId: unknown, listConfigHosts = defaultConfigHostLister) => {
  if (typeof machineId !== 'string') throw new Error('Invalid machine id.')
  const { machines } = readMachineSettings(store, listConfigHosts)
  const keptMachines = machines.filter((machine) => machine.id !== machineId)
  store.setSetting(SETTING_MACHINES, JSON.stringify(keptMachines))
  return readMachineSettings(store, listConfigHosts)
}

export const setSshConfigPath = (store: SettingsStore, configPath: unknown, listConfigHosts = defaultConfigHostLister) => {
  if (typeof configPath !== 'string') throw new Error('Invalid ssh config path.')
  const trimmedPath = configPath.trim()
  const validatedPath = trimmedPath === '' ? '' : assertLocalFilePath(trimmedPath, 'ssh config path')
  store.setSetting(SETTING_SSH_CONFIG_PATH, validatedPath)
  return readMachineSettings(store, listConfigHosts)
}

export const setRemoteRepoPath = (store: SettingsStore, request: unknown, listConfigHosts = defaultConfigHostLister) => {
  const { projectPath, machineRef, remotePath } = (request ?? {}) as Record<string, unknown>
  const isValidRequest = typeof projectPath === 'string' && typeof machineRef === 'string' && isRemoteMachine(machineRef)
  if (!isValidRequest) throw new Error('Invalid remote repo path request.')
  const settings = readMachineSettings(store, listConfigHosts)
  const validatedPath = assertRemoteRepoPath(remotePath)
  const projectPaths = { ...settings.remoteRepoPaths[projectPath], [machineRef]: validatedPath }
  const remoteRepoPaths = { ...settings.remoteRepoPaths, [projectPath]: projectPaths }
  store.setSetting(SETTING_REMOTE_REPO_PATHS, JSON.stringify(remoteRepoPaths))
  return { ...settings, remoteRepoPaths }
}
