import { defineStore } from 'pinia'

import { project999Api } from '@/services/project999Api'
import type { ReleaseRun } from '@/shared/release'

export const useReleaseStore = defineStore('release', {
  state: () => ({
    availableByProject: {} as Record<string, boolean>,
    runByProject: {} as Record<string, ReleaseRun>,
    isFollowingProgress: false
  }),

  actions: {
    runOf(projectPath: string): ReleaseRun | null {
      return this.runByProject[projectPath] ?? null
    },

    keepRun(run: ReleaseRun) {
      this.runByProject[run.projectPath] = run
    },

    followProgress() {
      if (this.isFollowingProgress) return
      this.isFollowingProgress = true
      project999Api.onReleaseProgress((run) => this.keepRun(run))
    },

    async load(projectPath: string) {
      if (!project999Api.canRelease()) return
      this.followProgress()
      const { available, run } = await project999Api.releaseStatus(projectPath)
      this.availableByProject[projectPath] = available
      if (run) this.keepRun(run)
    },

    check(projectPath: string) {
      return project999Api.checkRelease(projectPath)
    },

    async start(projectPath: string, checkId: string) {
      await project999Api.runRelease(projectPath, checkId)
    }
  }
})
