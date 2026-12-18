import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, rmSync } from 'node:fs'
import path from 'node:path'

import { shellQuote, type TabLiveness, type TerminalTab } from '../src/shared/projectTypes.js'

const markerPathFor = (markerDirectory: string, tabTitle: string): string => {
  const titleHash = createHash('sha256').update(tabTitle).digest('hex')
  return path.join(markerDirectory, titleHash)
}

export const commandMarkingExit = (markerDirectory: string, tabTitle: string, command: string): string => {
  mkdirSync(markerDirectory, { recursive: true })
  return `${command}; touch ${shellQuote(markerPathFor(markerDirectory, tabTitle))}`
}

export const clearExitMarkers = (markerDirectory: string, tabs: TerminalTab[]): void => {
  for (const { title } of tabs) {
    if (title) rmSync(markerPathFor(markerDirectory, title), { force: true })
  }
}

const hasExitMarker = (markerDirectory: string, tabTitle: string | undefined): boolean =>
  tabTitle !== undefined && existsSync(markerPathFor(markerDirectory, tabTitle))

export const withExitMarkers = (
  markerDirectory: string,
  tabTitles: (string | undefined)[],
  liveness: TabLiveness[]
): TabLiveness[] =>
  liveness.map((tabLiveness, index) => (hasExitMarker(markerDirectory, tabTitles[index]) ? 'gone' : tabLiveness))
