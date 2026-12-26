import { defineStore } from 'pinia'

import { projectTrackerApi } from '@/services/projectTrackerApi'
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
      projectTrackerApi.onReleaseProgress((run) => this.keepRun(run))
    },

    async load(projectPath: string) {
      if (!projectTrackerApi.canRelease()) return
      this.followProgress()
      const { available, run } = await projectTrackerApi.releaseStatus(projectPath)
      this.availableByProject[projectPath] = available
      if (run) this.keepRun(run)
    },

    check(projectPath: string) {
      return projectTrackerApi.checkRelease(projectPath)
    },

    async start(projectPath: string) {
      await projectTrackerApi.runRelease(projectPath)
    }
  }
})
