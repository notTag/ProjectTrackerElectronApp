import { describe, expect, it } from 'vitest'

import {
  addScanDirectory,
  createSeedState,
  mergeScannedProjects,
  removeScanDirectory,
  type ProjectRecord,
  type ProjectTrackerState
} from './projects'

describe('scan directory removal', () => {
  const projectAt = (path: string, notes = ''): ProjectRecord => ({
    path,
    name: path.split('/').pop()!,
    status: 'active',
    priority: 'high',
    notes,
    source: 'first-party',
    hasGit: true,
    hasPackageJson: false,
    hasReadme: false,
    lastScannedAt: '2026-01-01T00:00:00.000Z'
  })

  const stateWith = (scanDirectories: string[], projectPaths: string[]): ProjectTrackerState => ({
    ...createSeedState(),
    scanDirectories,
    hiddenPaths: ['/code/a/secret'],
    thirdPartyPaths: ['/code/a/lib'],
    snapshot: { projects: projectPaths.map((path) => projectAt(path, `notes for ${path}`)), failures: [] }
  })

  it('archives the removed directory\'s projects instead of dropping them', () => {
    const state = removeScanDirectory(stateWith(['/code/a', '/code/b'], ['/code/a/app', '/code/b/app']), '/code/a')
    expect(state.scanDirectories).toEqual(['/code/b'])
    expect(state.snapshot.projects.map((project) => [project.path, Boolean(project.archived)])).toEqual([
      ['/code/a/app', true],
      ['/code/b/app', false]
    ])
    expect(state.snapshot.projects[0].notes).toBe('notes for /code/a/app')
    expect(state.hiddenPaths).toEqual(['/code/a/secret'])
    expect(state.thirdPartyPaths).toEqual(['/code/a/lib'])
  })

  it('keeps projects still covered by a nested scan directory', () => {
    const state = removeScanDirectory(stateWith(['/code', '/code/a'], ['/code/a/app']), '/code')
    expect(state.snapshot.projects.map((project) => project.path)).toEqual(['/code/a/app'])
    expect(state.snapshot.projects[0].archived).toBeUndefined()
  })

  it('restores archived projects, notes intact, when their directory is added back', () => {
    const archived = removeScanDirectory(stateWith(['/code/a'], ['/code/a/app']), '/code/a')
    const restored = addScanDirectory(archived, '/code/a')
    expect(restored.scanDirectories).toEqual(['/code/a'])
    expect(restored.snapshot.projects[0]).toMatchObject({ archived: false, notes: 'notes for /code/a/app', priority: 'high' })
  })

  it('carries archived projects through a scan that cannot see them', () => {
    const archived = removeScanDirectory(stateWith(['/code/a', '/code/b'], ['/code/a/app', '/code/b/app']), '/code/a')
    const merged = mergeScannedProjects(archived, [projectAt('/code/b/app')], [])
    expect(merged.snapshot.projects.map((project) => project.path)).toEqual(['/code/b/app', '/code/a/app'])
    expect(merged.snapshot.projects[1].archived).toBe(true)
  })

  const unknownAt = (path: string): ProjectRecord => ({ ...projectAt(path), status: 'unknown' })
  const statusesOf = (state: ProjectTrackerState) => state.snapshot.projects.map((project) => project.status)

  it('makes the first project ever added active and leaves later ones unknown', () => {
    const seedState = createSeedState()
    const firstScanResults = [unknownAt('/code/a/one'), unknownAt('/code/a/two')]
    const firstScan = mergeScannedProjects(seedState, firstScanResults, [])
    expect(statusesOf(firstScan)).toEqual(['active', 'unknown'])

    const pausedProjects = firstScan.snapshot.projects.map((project) => ({ ...project, status: 'paused' as const }))
    const userEdited = { ...firstScan, snapshot: { ...firstScan.snapshot, projects: pausedProjects } }
    const rescanResults = [...firstScanResults, unknownAt('/code/a/three')]
    const rescan = mergeScannedProjects(userEdited, rescanResults, [])
    expect(statusesOf(rescan)).toEqual(['paused', 'paused', 'unknown'])
  })

  it('skips third-party projects when picking the first one to make active', () => {
    const thirdParty: ProjectRecord = { ...unknownAt('/code/a/lib'), source: 'third-party' }
    const firstScanResults = [thirdParty, unknownAt('/code/a/one')]
    const firstScan = mergeScannedProjects(createSeedState(), firstScanResults, [])
    expect(statusesOf(firstScan)).toEqual(['unknown', 'active'])
  })

  it('makes nothing active once projects are known, even with no scan time saved', () => {
    const emptySnapshot = { scannedAt: '2026-01-01T00:00:00.000Z', projects: [], failures: [] }
    const emptiedAfterScan = { ...stateWith(['/code/a'], []), snapshot: emptySnapshot }
    const afterEmptiedList = mergeScannedProjects(emptiedAfterScan, [unknownAt('/code/a/one')], [])
    expect(statusesOf(afterEmptiedList)).toEqual(['unknown'])

    const legacyWithoutScanTime = stateWith(['/code/a'], ['/code/a/one'])
    const legacyScanResults = [unknownAt('/code/a/new'), unknownAt('/code/a/one')]
    const legacyRescan = mergeScannedProjects(legacyWithoutScanTime, legacyScanResults, [])
    expect(statusesOf(legacyRescan)).toEqual(['unknown', 'active'])
  })

  it('carries hidden projects through a scan, since the scanner skips their folders', () => {
    const state = stateWith(['/code/a'], ['/code/a/app', '/code/a/secret'])
    const merged = mergeScannedProjects(state, [projectAt('/code/a/app')], [])
    expect(merged.snapshot.projects.map((project) => project.path)).toEqual(['/code/a/app', '/code/a/secret'])
    expect(merged.snapshot.projects[1].notes).toBe('notes for /code/a/secret')
  })
})
