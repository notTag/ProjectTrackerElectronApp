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

  const tsc = spawn('tsc', TSC_ARGS, { stdio: ['ignore', 'pipe', 'inherit'] })

  const launchElectron = () => {
    electronApp = spawn(electronBinary, ['.'], { stdio: 'inherit' })
    electronApp.on('exit', (exitCode) => {
      if (isRestarting) {
        isRestarting = false
        launchElectron()
        return
      }
      tsc.kill()
      process.exitCode = exitCode ?? 0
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
    if (!succeeded) return
    if (electronApp) relaunchElectron()
    else launchElectron()
  }

  createInterface({ input: tsc.stdout }).on('line', onTscLine)
  tsc.on('exit', (exitCode) => {
    if (exitCode === null) return
    electronApp?.kill()
    process.exitCode = exitCode
  })
}

const entryScriptUrl = () => {
  const entryScriptPath = process.argv[1]
  if (!entryScriptPath) return null
  const resolvedEntryPath = realpathSync(entryScriptPath)
  return pathToFileURL(resolvedEntryPath).href
}
const isRunDirectly = import.meta.url === entryScriptUrl()

if (isRunDirectly) runElectronWithMainReload()
