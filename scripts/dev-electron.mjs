import { spawn } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { pathToFileURL } from 'node:url'

import electronBinary from 'electron'

const TSC_ARGS = ['-p', 'tsconfig.electron.json', '--watch', '--preserveWatchOutput']
const COMPILE_SUMMARY = /Found (\d+) errors?\. Watching for file changes/

export const compileSucceeded = (tscLine) => {
  const summary = COMPILE_SUMMARY.exec(tscLine)
  if (!summary) return null
  const errorCount = Number(summary[1])
  return errorCount === 0
}

const runElectronWithMainReload = () => {
  let electronApp = null
  let isRestarting = false
  let isShuttingDown = false

  const tsc = spawn('tsc', TSC_ARGS, { stdio: ['ignore', 'pipe', 'inherit'] })

  const shutDown = (exitCode) => {
    if (isShuttingDown) return
    isShuttingDown = true
    process.exitCode = exitCode
    tsc.kill()
    electronApp?.kill()
  }

  const failToSpawn = (commandName) => (spawnError) => {
    console.error(`Could not start ${commandName}: ${spawnError.message}`)
    shutDown(1)
  }

  const launchElectron = () => {
    electronApp = spawn(electronBinary, ['.'], { stdio: 'inherit' })
    electronApp.on('error', failToSpawn('Electron'))
    electronApp.on('exit', (exitCode, signal) => {
      if (isRestarting && !isShuttingDown) {
        isRestarting = false
        launchElectron()
        return
      }
      const crashedBySignal = signal !== null
      shutDown(crashedBySignal ? 1 : exitCode)
    })
  }

  const relaunchElectron = () => {
    if (isRestarting) return
    console.log('Main process recompiled, restarting Electron')
    isRestarting = true
    electronApp.kill()
  }

  const onTscLine = (tscLine) => {
    console.log(tscLine)
    const succeeded = compileSucceeded(tscLine)
    if (!succeeded || isShuttingDown) return
    if (electronApp) relaunchElectron()
    else launchElectron()
  }

  createInterface({ input: tsc.stdout }).on('line', onTscLine)
  tsc.on('error', failToSpawn('tsc'))
  tsc.on('exit', (exitCode) => shutDown(exitCode || 1))
}

const entryScriptUrl = () => {
  const entryScriptPath = process.argv[1]
  if (!entryScriptPath) return null
  try {
    const resolvedEntryPath = realpathSync(entryScriptPath)
    return pathToFileURL(resolvedEntryPath).href
  } catch {
    return null
  }
}
const isRunDirectly = import.meta.url === entryScriptUrl()

if (isRunDirectly) runElectronWithMainReload()
