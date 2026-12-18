import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { clearExitMarkers, commandMarkingExit, withExitMarkers } from './tabExitMarkers.js'

describe('tab exit markers', () => {
  const markerRoots: string[] = []
  const newMarkerDirectory = () => {
    const root = mkdtempSync(path.join(os.tmpdir(), 'tab-exits-'))
    markerRoots.push(root)
    return path.join(root, "it's markers")
  }

  afterEach(() => {
    markerRoots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }))
  })

  it('marks a tab gone once its command ends, even when the agent fails', () => {
    const markerDirectory = newMarkerDirectory()
    const command = commandMarkingExit(markerDirectory, 'hermes tab', 'false')
    expect(withExitMarkers(markerDirectory, ['hermes tab'], ['unknown'])).toEqual(['unknown'])
    execFileSync('sh', ['-c', `${command}; exit 0`])
    expect(withExitMarkers(markerDirectory, ['hermes tab', 'other tab', undefined], ['unknown', 'alive', 'unknown'])).toEqual([
      'gone',
      'alive',
      'unknown'
    ])
  })

  it('clears an earlier run\'s marker when a tab with the same title launches again', () => {
    const markerDirectory = newMarkerDirectory()
    execFileSync('sh', ['-c', commandMarkingExit(markerDirectory, 'tab', 'true')])
    execFileSync('sh', ['-c', commandMarkingExit(markerDirectory, 'other', 'true')])
    clearExitMarkers(markerDirectory, [{ command: 'hermes', title: 'tab' }, { command: 'claude' }])
    expect(withExitMarkers(markerDirectory, ['tab', 'other'], ['unknown', 'unknown'])).toEqual(['unknown', 'gone'])
  })
})
