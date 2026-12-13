import { execFile } from 'node:child_process'
import { lstatSync, mkdirSync, readdirSync, realpathSync, rmSync, statSync } from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'

import type { NewProjectRequest } from '../src/shared/projectTypes.js'
import { MAX_SCAN_DEPTH, SKIP_NAMES, hasAnyMarker } from './scanner/projectScanner.js'
import { GIT_TIMEOUT_MS } from './ticketWorktree.js'

const execFileAsync = promisify(execFile)

const MAX_NAME_BYTES = 255

export interface ScanScope {
  scanDirectories: string[]
  projectPaths: string[]
  hiddenPaths: string[]
}

export type GitInit = (directory: string) => Promise<unknown>

const runGitInit: GitInit = (directory) =>
  execFileAsync('git', ['init'], { cwd: directory, timeout: GIT_TIMEOUT_MS, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } })

const isInside = (target: string, parent: string) => target === parent || target.startsWith(`${parent}/`)

const realPathOrSelf = (directory: string) => {
  try {
    return realpathSync(directory)
  } catch {
    return path.resolve(directory)
  }
}

const isScannerSkipped = (segment: string) => segment.startsWith('.') || SKIP_NAMES.has(segment)

const assertProjectName = (name: string) => {
  if (!name) throw new Error('Project name is required.')
  if (/[/\\\0]/.test(name)) throw new Error(`"${name}" must be a single folder name, without "/" or "\\".`)
  if (name.startsWith('.')) throw new Error(`"${name}" can't start with ".": Scan skips hidden folders.`)
  if (Buffer.byteLength(name) > MAX_NAME_BYTES) throw new Error(`Project name is longer than ${MAX_NAME_BYTES} bytes.`)
}

const closestScanRoot = (directory: string, scanDirectories: string[]) =>
  scanDirectories
    .filter((scanDirectory) => isInside(directory, scanDirectory))
    .sort((first, second) => second.length - first.length)[0]

export const resolveNewProjectTarget = (name: string, parentDirectory: string, scope: ScanScope) => {
  assertProjectName(name)
  const scanRoot = closestScanRoot(parentDirectory, scope.scanDirectories)
  if (!scanRoot) throw new Error(`${parentDirectory} is outside the scan directories. Add it with "Add" first.`)

  const target = path.join(parentDirectory, name)
  const segmentsBelowRoot = path.relative(scanRoot, target).split(path.sep)
  if (segmentsBelowRoot.length > MAX_SCAN_DEPTH) {
    throw new Error(`${target} is more than ${MAX_SCAN_DEPTH} folders below ${scanRoot}; Scan would not reach it.`)
  }
  const skippedSegment = segmentsBelowRoot.find(isScannerSkipped)
  if (skippedSegment) throw new Error(`Scan skips "${skippedSegment}" folders, so ${target} would not show up.`)

  const enclosingProject = scope.projectPaths.find((projectPath) => isInside(parentDirectory, projectPath))
  if (enclosingProject) throw new Error(`${parentDirectory} is inside project ${enclosingProject}; it would not be scanned.`)
  const hiddenAncestor = scope.hiddenPaths.find((hiddenPath) => isInside(target, hiddenPath))
  if (hiddenAncestor) throw new Error(`${target} is inside hidden path ${hiddenAncestor}; it would not show up.`)
  return target
}

const assertMissing = (target: string) => {
  try {
    lstatSync(target)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
    throw error
  }
  throw new Error(`${target} already exists.`)
}

const realDirectoryOf = (directory: string) => {
  if (!path.isAbsolute(directory)) throw new Error(`Parent directory must be an absolute path: "${directory}".`)
  let realDirectory: string
  try {
    realDirectory = realpathSync(directory)
  } catch {
    throw new Error(`${directory} does not exist.`)
  }
  if (!statSync(realDirectory).isDirectory()) throw new Error(`${directory} is not a directory.`)
  return realDirectory
}

const isProjectFolder = (directory: string) => {
  const lowerCaseEntries = new Set(readdirSync(directory).map((entry) => entry.toLowerCase()))
  return hasAnyMarker(lowerCaseEntries)
}

const assertNoProjectOnDiskAbove = (target: string, scanDirectories: string[]) => {
  const parent = path.dirname(target)
  const scanRoot = closestScanRoot(parent, scanDirectories) ?? parent
  const segmentsBelowRoot = path.relative(scanRoot, parent).split(path.sep).filter(Boolean)
  const foldersScanWalks = segmentsBelowRoot.map((_, index) => path.join(scanRoot, ...segmentsBelowRoot.slice(0, index + 1)))
  const enclosingProject = [scanRoot, ...foldersScanWalks].find(isProjectFolder)
  if (enclosingProject) throw new Error(`${parent} is inside project ${enclosingProject}; it would not be scanned.`)
}

const gitErrorOf =(error: unknown) => (error as { stderr?: string }).stderr?.trim() || String(error)

export const createProject = async (request: NewProjectRequest, scope: ScanScope, gitInit: GitInit = runGitInit) => {
  const realParent = realDirectoryOf(request.parentDirectory.trim())
  const realScope: ScanScope = {
    scanDirectories: scope.scanDirectories.map(realPathOrSelf),
    projectPaths: scope.projectPaths.map(realPathOrSelf),
    hiddenPaths: scope.hiddenPaths.map(realPathOrSelf)
  }
  const target = resolveNewProjectTarget(request.name.trim(), realParent, realScope)
  assertNoProjectOnDiskAbove(target, realScope.scanDirectories)
  assertMissing(target)
  mkdirSync(target)
  try {
    await gitInit(target)
  } catch (error) {
    rmSync(target, { recursive: true, force: true })
    throw new Error(`git init failed: ${gitErrorOf(error)}`)
  }
  return { path: target }
}
