import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, rmSync } from 'node:fs'
import path from 'node:path'

import { shellQuote, type TabLiveness } from '../src/shared/projectTypes.js'

const markerPathFor = (markerDirectory: string, tabTitle: string): string => {
  const titleHash = createHash('sha256').update(tabTitle).digest('hex')
  return path.join(markerDirectory, titleHash)
}

export const commandMarkingExit = (markerDirectory: string, tabTitle: string, command: string): string => {
  const markerPath = markerPathFor(markerDirectory, tabTitle)
  mkdirSync(markerDirectory, { recursive: true })
  rmSync(markerPath, { force: true })
  return `${command}; touch ${shellQuote(markerPath)}`
}

const hasExitMarker = (markerDirectory: string, tabTitle: string | undefined): boolean =>
  tabTitle !== undefined && existsSync(markerPathFor(markerDirectory, tabTitle))

export const withExitMarkers = (
  markerDirectory: string,
  tabTitles: (string | undefined)[],
  liveness: TabLiveness[]
): TabLiveness[] =>
  liveness.map((tabLiveness, index) => (hasExitMarker(markerDirectory, tabTitles[index]) ? 'gone' : tabLiveness))
