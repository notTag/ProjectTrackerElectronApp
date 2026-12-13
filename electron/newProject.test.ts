import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { createProject, resolveNewProjectTarget, type ScanScope } from './newProject.js'

const createdRoots: string[] = []

afterEach(() => {
  for (const root of createdRoots.splice(0)) rmSync(root, { recursive: true, force: true })
})

const setUp = () => {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'new-project-test-')))
  createdRoots.push(root)
  const scanDirectory = path.join(root, 'Code')
  const outside = path.join(root, 'Outside')
  mkdirSync(scanDirectory)
  mkdirSync(outside)
  const scope: ScanScope = { scanDirectories: [scanDirectory], projectPaths: [], hiddenPaths: [] }
  return { root, scanDirectory, outside, scope }
}

describe('resolveNewProjectTarget', () => {
  const scope: ScanScope = { scanDirectories: ['/code'], projectPaths: ['/code/app'], hiddenPaths: ['/code/secret'] }

  it.each(['', 'a/b', 'a\\b', '..', '.', '.hidden', 'nul\0byte', 'x'.repeat(256)])('rejects the name %j', (name) => {
    expect(() => resolveNewProjectTarget(name, '/code', scope)).toThrow()
  })

  it('rejects a parent outside every scan directory', () => {
    expect(() => resolveNewProjectTarget('demo', '/tmp', scope)).toThrow('outside the scan directories')
    expect(() => resolveNewProjectTarget('demo', '/codex', scope)).toThrow('outside the scan directories')
  })

  it('rejects targets Scan would never reach', () => {
    expect(() => resolveNewProjectTarget('demo', '/code/a/b/c/d', scope)).toThrow('more than 4 folders')
    expect(() => resolveNewProjectTarget('demo', '/code/node_modules', scope)).toThrow('Scan skips "node_modules"')
    expect(() => resolveNewProjectTarget('demo', '/code/.config', scope)).toThrow('Scan skips ".config"')
    expect(() => resolveNewProjectTarget('dist', '/code', scope)).toThrow('Scan skips "dist"')
    expect(() => resolveNewProjectTarget('demo', '/code/app/packages', scope)).toThrow('inside project /code/app')
    expect(() => resolveNewProjectTarget('demo', '/code/secret', scope)).toThrow('inside hidden path')
  })

  it('accepts a target up to 4 folders below its closest scan root', () => {
    expect(resolveNewProjectTarget('demo', '/code/a/b/c', scope)).toBe('/code/a/b/c/demo')
    const nestedScope = { ...scope, scanDirectories: ['/code', '/code/a/b/c/d'] }
    expect(resolveNewProjectTarget('demo', '/code/a/b/c/d', nestedScope)).toBe('/code/a/b/c/d/demo')
  })
})

describe('createProject', () => {
  it('creates the folder with a git repo inside a scan directory', async () => {
    const { scanDirectory, scope } = setUp()
    const created = await createProject({ name: ' demo ', parentDirectory: scanDirectory }, scope)
    expect(created).toEqual({ path: path.join(scanDirectory, 'demo') })
    expect(existsSync(path.join(scanDirectory, 'demo', '.git'))).toBe(true)
  })

  it('refuses an existing target and leaves it alone', async () => {
    const { scanDirectory, scope } = setUp()
    mkdirSync(path.join(scanDirectory, 'demo'))
    await expect(createProject({ name: 'demo', parentDirectory: scanDirectory }, scope)).rejects.toThrow('already exists')
    expect(readdirSync(path.join(scanDirectory, 'demo'))).toEqual([])
  })

  it('refuses a relative, missing or outside parent', async () => {
    const { root, outside, scope } = setUp()
    await expect(createProject({ name: 'demo', parentDirectory: 'Code' }, scope)).rejects.toThrow('absolute path')
    await expect(createProject({ name: 'demo', parentDirectory: path.join(root, 'nope') }, scope)).rejects.toThrow(
      'does not exist'
    )
    await expect(createProject({ name: 'demo', parentDirectory: outside }, scope)).rejects.toThrow('outside the scan directories')
    await expect(createProject({ name: '../demo', parentDirectory: path.join(root, 'Code') }, scope)).rejects.toThrow(
      'single folder name'
    )
    expect(existsSync(path.join(root, 'demo'))).toBe(false)
  })

  it('refuses a symlink inside a scan directory that points outside it', async () => {
    const { scanDirectory, outside, scope } = setUp()
    const escape = path.join(scanDirectory, 'escape')
    symlinkSync(outside, escape)
    await expect(createProject({ name: 'demo', parentDirectory: escape }, scope)).rejects.toThrow('outside the scan directories')
    expect(existsSync(path.join(outside, 'demo'))).toBe(false)
  })

  it('refuses a parent inside an existing project', async () => {
    const { scanDirectory, scope } = setUp()
    const projectPath = path.join(scanDirectory, 'app')
    mkdirSync(projectPath)
    const projectScope = { ...scope, projectPaths: [projectPath] }
    await expect(createProject({ name: 'demo', parentDirectory: projectPath }, projectScope)).rejects.toThrow('inside project')
  })

  it('refuses a parent that became a project on disk since the last scan', async () => {
    const { scanDirectory, scope } = setUp()
    const unscannedProject = path.join(scanDirectory, 'tools')
    mkdirSync(unscannedProject)
    writeFileSync(path.join(unscannedProject, 'Package.json'), '{}')
    await expect(createProject({ name: 'demo', parentDirectory: unscannedProject }, scope)).rejects.toThrow(
      `inside project ${unscannedProject}`
    )
    expect(existsSync(path.join(unscannedProject, 'demo'))).toBe(false)
  })

  it('removes the new folder when git init fails', async () => {
    const { scanDirectory, scope } = setUp()
    const failingGitInit = () => Promise.reject(Object.assign(new Error('boom'), { stderr: 'git exploded' }))
    await expect(createProject({ name: 'demo', parentDirectory: scanDirectory }, scope, failingGitInit)).rejects.toThrow(
      'git init failed: git exploded'
    )
    expect(existsSync(path.join(scanDirectory, 'demo'))).toBe(false)
  })
})
