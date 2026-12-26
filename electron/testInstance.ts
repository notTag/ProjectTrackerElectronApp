import type { BrowserWindow, Screen } from 'electron'
import path from 'node:path'

import { appVariable, legacyUserDataPathBeside } from './legacyNames.js'
import { decideWindowShow, readSpaceSnapshot } from './spaces.js'

const ORIGIN_SPACE_POLL_MS = 1000

export const isTestInstance = (env: NodeJS.ProcessEnv) => appVariable(env, 'TEST_INSTANCE') === '1'

export const originSpaceIdFrom = (env: NodeJS.ProcessEnv): number | null => {
  const spaceId = Number(appVariable(env, 'ORIGIN_SPACE'))
  return Number.isInteger(spaceId) && spaceId > 0 ? spaceId : null
}

export const liveUserDataPath = (homeDirectory: string) =>
  path.join(homeDirectory, 'Library/Application Support/Project999')

export const isLiveUserData = (userDataPath: string, homeDirectory: string) => {
  const livePath = liveUserDataPath(homeDirectory)
  return [livePath, legacyUserDataPathBeside(livePath)].includes(path.resolve(userDataPath))
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const centerOnDisplay = (window: BrowserWindow, displayId: number, screen: Screen) => {
  const display = screen.getAllDisplays().find((candidate) => candidate.id === displayId)
  const alreadyThere = screen.getDisplayMatching(window.getBounds()).id === displayId
  if (!display || alreadyThere) return
  const { width, height } = window.getBounds()
  const area = display.workArea
  const x = Math.round(area.x + (area.width - width) / 2)
  const y = Math.round(area.y + (area.height - height) / 2)
  window.setBounds({ x, y, width, height })
}

export const showOnOriginSpace = async (window: BrowserWindow, originSpaceId: number | null, screen: Screen) => {
  while (!window.isDestroyed()) {
    const decision = decideWindowShow(originSpaceId, await readSpaceSnapshot())
    if (decision.show) {
      if (window.isDestroyed()) return
      if (decision.displayId !== null) centerOnDisplay(window, decision.displayId, screen)
      window.showInactive()
      return
    }
    await sleep(ORIGIN_SPACE_POLL_MS)
  }
}
