import { defineStore } from 'pinia'

import { ipcErrorMessage } from '@/components/board/boardFormat'
import { projectTrackerApi } from '@/services/projectTrackerApi'
import {
  isKnownMachine,
  isRemoteMachine,
  missingRemotePathError,
  unknownMachineError,
  type RemoteTarget,
  machineLabel,
  remoteMachineOptions,
  remoteRepoPathOf,
  type MachineSettings,
  type SavedMachine
} from '@/shared/projectTypes'

const remotePathKey = (projectPath: string, machineRef: string) => `${projectPath}\n${machineRef}`
const SAVING_REMOTE_PATH = 'Saving the remote repo path…'

const EMPTY_SETTINGS: MachineSettings = { machines: [], sshConfigPath: '', configHosts: [], remoteRepoPaths: {} }

export const useMachinesStore = defineStore('machines', {
  state: () => ({
    settings: EMPTY_SETTINGS,
    loaded: false,
    remotePathSaveBlockers: {} as Record<string, string>
  }),

  getters: {
    remoteOptions: (state) => remoteMachineOptions(state.settings)
  },

  actions: {
    async load() {
      this.settings = await projectTrackerApi.listMachines()
      this.loaded = true
    },

    async loadOnce() {
      if (!this.loaded) await this.load()
    },

    labelOf(machineRef: string) {
      return machineLabel(this.settings, machineRef)
    },

    isKnown(machineRef: string) {
      return isKnownMachine(this.settings, machineRef)
    },

    remotePathFor(projectPath: string, machineRef: string) {
      return remoteRepoPathOf(this.settings, projectPath, machineRef)
    },

    remoteTarget(projectPath: string, machineRef: string): RemoteTarget | undefined {
      if (!isRemoteMachine(machineRef)) return undefined
      return { machine: machineRef, remotePath: this.remotePathFor(projectPath, machineRef) }
    },

    remotePathsFor(projectPath: string, machineRefs: string[]): Record<string, string> {
      const remoteRefs = machineRefs.filter(isRemoteMachine)
      return Object.fromEntries(remoteRefs.map((machineRef) => [machineRef, this.remotePathFor(projectPath, machineRef)]))
    },

    remotePathSaveBlocker(projectPath: string, machineRef: string): string | undefined {
      return this.remotePathSaveBlockers[remotePathKey(projectPath, machineRef)]
    },

    launchBlocker(projectPath: string, machineRef: string): string | null {
      if (!isRemoteMachine(machineRef)) return null
      if (!this.isKnown(machineRef)) return unknownMachineError(machineRef)
      const saveBlocker = this.remotePathSaveBlocker(projectPath, machineRef)
      if (saveBlocker) return saveBlocker
      if (!this.remotePathFor(projectPath, machineRef)) return missingRemotePathError(this.labelOf(machineRef))
      return null
    },

    async saveMachine(machine: Omit<SavedMachine, 'id'> & { id?: string }) {
      this.settings = await projectTrackerApi.saveMachine(machine)
    },

    async removeMachine(machineId: string) {
      this.settings = await projectTrackerApi.removeMachine(machineId)
    },

    async setSshConfigPath(configPath: string) {
      this.settings = await projectTrackerApi.setSshConfigPath(configPath)
    },

    async rememberRemotePath(projectPath: string, machineRef: string, remotePath: string) {
      const trimmedPath = remotePath.trim()
      if (!trimmedPath) return
      const saveKey = remotePathKey(projectPath, machineRef)
      if (this.remotePathFor(projectPath, machineRef) === trimmedPath) {
        delete this.remotePathSaveBlockers[saveKey]
        return
      }
      this.remotePathSaveBlockers[saveKey] = SAVING_REMOTE_PATH
      try {
        this.settings = await projectTrackerApi.setRemoteRepoPath(projectPath, machineRef, trimmedPath)
        delete this.remotePathSaveBlockers[saveKey]
      } catch (error) {
        this.remotePathSaveBlockers[saveKey] = ipcErrorMessage(error)
      }
    },

    testMachine(machineRef: string) {
      return projectTrackerApi.testMachine(machineRef)
    }
  }
})
