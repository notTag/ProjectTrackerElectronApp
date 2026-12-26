import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeTheme, net, protocol, safeStorage, screen, shell } from 'electron'
// electron-updater exposes `autoUpdater` as a lazy getter on a CommonJS module,
// which Node's ESM named-export detection cannot see. Default import or bust.
import electronUpdater from 'electron-updater'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { createApiKeyStore, isApiKeyProvider } from './apiKeys.js'
import { startUpdateCheck } from './autoUpdate.js'
import { resolveGithubToken } from './github.js'
import { createGithubAssetUpload, createGithubRequest } from './githubRequest.js'
import { APP_NAME, EXTERNAL_CHANGE_POLL_MS, assertScannedProjectPath, createIpcHandlers, type CallContext } from './ipcHandlers.js'
import { detectModels } from './modelDetection.js'
import { appVariable } from './legacyNames.js'
import { watchPageGone } from './pageGone.js'
import { createReleaseService } from './release.js'
import { isReleaseCommandRunning, readBuildFile, readPackageJson, runGit, runInLoginShell, stopReleaseCommands } from './releaseHost.js'
import { readActiveSpaceId } from './spaces.js'
import { isLiveUserData, isTestInstance, originSpaceIdFrom, showOnOriginSpace } from './testInstance.js'
import { DATABASE_FILE_NAME, StateRepository } from './storage/stateRepository.js'
import { assertTrustedSenderUrl, isAppPageUrl } from './trustedSender.js'
import { addTicketImages, attachmentsRootOf, resolveAttachmentPath } from './ticketImages.js'
import { assertDatabaseRenamed, migrateLegacyUserData } from './userDataMigration.js'
import { API_KEY_PROVIDERS } from '../src/shared/apiKeys.js'
import { ATTACHMENT_EXTENSIONS } from '../src/shared/attachments.js'
import { IPC_CHANNELS } from '../src/shared/bridgeApi.js'
import { isWebUrl, type ModelDetection } from '../src/shared/projectTypes.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const devServerUrl = process.env.VITE_DEV_SERVER_URL
const bundledPagePath = path.join(app.getAppPath(), 'out/renderer/index.html')
const appPageUrl = devServerUrl ?? pathToFileURL(bundledPagePath).href

// Runs recorded as running before this moment belong to a process that is gone.
const APP_STARTED_AT = new Date().toISOString()
let stateRepository: StateRepository
const windowRepositories = new Map<Electron.WebContents, StateRepository>()
const NEW_WINDOW_OFFSET = 24

app.setName(APP_NAME)

// Point a test run at a throwaway database instead of the user's real one
// (smoke test, corrupt-DB check). Must run before anything reads userData.
const userDataOverride = appVariable(process.env, 'USER_DATA')
if (userDataOverride) app.setPath('userData', path.resolve(userDataOverride))
const testInstance = isTestInstance(process.env)
if (testInstance && isLiveUserData(app.getPath('userData'), app.getPath('home'))) {
  console.error(`Test instance refused: userData is the live database folder (${app.getPath('userData')}).`)
  process.exit(1)
}
try {
  if (userDataOverride) assertDatabaseRenamed(app.getPath('userData'))
  else migrateLegacyUserData(app.getPath('userData'), app.isPackaged)
} catch (error) {
  const message = error instanceof Error ? error.message : String(error)
  console.error(message)
  dialog.showErrorBox(`${APP_NAME} could not open your data`, message)
  process.exit(1)
}
const attachmentsRoot = attachmentsRootOf(app.getPath('userData'))
const databasePath = path.join(app.getPath('userData'), DATABASE_FILE_NAME)
const apiKeys = createApiKeyStore(app.getPath('userData'), safeStorage)

let modelDetection: Promise<ModelDetection> | undefined
const refreshModelDetection = () => {
  const keys = Object.fromEntries(API_KEY_PROVIDERS.map((provider) => [provider, apiKeys.resolve(provider)]))
  modelDetection = detectModels(app.getPath('home'), keys)
  return modelDetection
}

// Dev serves the renderer from the Vite http origin, where Chromium refuses
// file:// images, so thumbnails load through this scheme in dev and packaged alike.
const TICKET_IMAGE_SCHEME = 'ticket-image'
protocol.registerSchemesAsPrivileged([
  { scheme: TICKET_IMAGE_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }
])

// Packaged/hardened-runtime builds on some Apple Silicon GPUs garble glyph
// rasterization (correct DOM, scrambled on-screen text). Software compositing
// renders correctly, so disable hardware acceleration. Must run before app ready.
app.disableHardwareAcceleration()

const getIconPath = () => path.join(app.getAppPath(), 'assets/app-icon.png')

const assertTrustedSender = (event: Electron.IpcMainInvokeEvent) =>
  assertTrustedSenderUrl(event.senderFrame?.url, appPageUrl)

const cascadedPosition = () => {
  const anchorWindow = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows().at(-1)
  if (!anchorWindow) return {}
  const [x, y] = anchorWindow.getPosition()
  return { x: x + NEW_WINDOW_OFFSET, y: y + NEW_WINDOW_OFFSET }
}

const repositoryOf = (sender: Electron.WebContents) => {
  const repository = windowRepositories.get(sender)
  if (!repository) throw new Error('No repository for this window.')
  return repository
}

const windowOf = ({ repository }: CallContext) => {
  for (const [webContents, windowRepository] of windowRepositories) {
    if (windowRepository === repository) return BrowserWindow.fromWebContents(webContents)
  }
  return null
}

const createWindow = async () => {
  const repository = new StateRepository(app.getPath('userData'))
  const window = new BrowserWindow({
    ...cascadedPosition(),
    width: 1280,
    height: 840,
    minWidth: 960,
    minHeight: 680,
    title: APP_NAME,
    icon: getIconPath(),
    backgroundColor: '#f7f7f2',
    // Hide the native title bar so the renderer paints a themed strip into that
    // space; the traffic lights stay and are inset to sit inside the strip.
    titleBarStyle: 'hidden',
    trafficLightPosition: { x: 12, y: 17 },
    show: !testInstance,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: !testInstance
    }
  })
  const { webContents } = window
  windowRepositories.set(webContents, repository)
  window.on('closed', () => {
    windowRepositories.get(webContents)?.close()
    windowRepositories.delete(webContents)
  })
  if (testInstance) void showOnOriginSpace(window, originSpaceIdFrom(process.env), screen)

  webContents.on('found-in-page', (_event, result) => {
    webContents.send('page-find:result', { activeMatchOrdinal: result.activeMatchOrdinal, matches: result.matches, finalUpdate: result.finalUpdate })
  })

  webContents.setWindowOpenHandler(({ url }) => {
    if (isWebUrl(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })

  webContents.on('will-navigate', (event, url) => {
    if (isAppPageUrl(url, appPageUrl)) return

    event.preventDefault()
    if (isWebUrl(url)) void shell.openExternal(url)
  })

  await window.loadURL(appPageUrl)
}

// The menu is built before the repository exists, so both handlers guard it.
const backUpDatabaseNow = () => {
  if (!stateRepository) return
  try {
    const snapshotPath = stateRepository.backUpNow()
    shell.showItemInFolder(snapshotPath)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    dialog.showErrorBox('Backup failed', message)
  }
}

const showBackupsInFinder = async () => {
  if (!stateRepository) return
  const snapshotsPath = stateRepository.snapshotsDirectory
  try {
    // openPath fails on a missing directory, and the first launch has no snapshot yet.
    mkdirSync(snapshotsPath, { recursive: true })
    const openError = await shell.openPath(snapshotsPath)
    if (openError) throw new Error(openError)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    dialog.showErrorBox('Could not show backups', message)
  }
}

const configureApplicationMenu = () => {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: APP_NAME,
        submenu: [
          { role: 'about', label: `About ${APP_NAME}` },
          { type: 'separator' },
          { role: 'services' },
          { type: 'separator' },
          { role: 'hide', label: `Hide ${APP_NAME}` },
          { role: 'hideOthers' },
          { role: 'unhide' },
          { type: 'separator' },
          { role: 'quit', label: `Quit ${APP_NAME}` }
        ]
      },
      {
        label: 'File',
        submenu: [
          { label: 'New Window', accelerator: 'CmdOrCtrl+Shift+N', click: () => void createWindow() },
          { type: 'separator' },
          { label: 'Back Up Database Now', click: backUpDatabaseNow },
          { label: 'Show Backups in Finder', click: showBackupsInFinder },
          { type: 'separator' },
          { role: 'close' }
        ]
      },
      {
        label: 'Edit',
        submenu: [
          { role: 'undo' },
          { role: 'redo' },
          { type: 'separator' },
          { role: 'cut' },
          { role: 'copy' },
          { role: 'paste' },
          { role: 'selectAll' }
        ]
      },
      {
        label: 'View',
        submenu: [
          { role: 'reload' },
          { role: 'forceReload' },
          { role: 'toggleDevTools' },
          { type: 'separator' },
          { role: 'resetZoom' },
          { role: 'zoomIn' },
          { role: 'zoomOut' },
          { type: 'separator' },
          { role: 'togglefullscreen' }
        ]
      },
      {
        label: 'Window',
        submenu: [{ role: 'minimize' }, { role: 'zoom' }, { type: 'separator' }, { role: 'front' }]
      }
    ])
  )
}

const sendToEveryWindow = (channel: string, message?: unknown) => {
  for (const webContents of windowRepositories.keys()) {
    if (!webContents.isDestroyed()) webContents.send(channel, message)
  }
}

const registerReleaseIpc = () => {
  const releases = createReleaseService({
    git: runGit,
    runCommand: runInLoginShell,
    readPackageJson,
    readBuildFile,
    requestGithub: createGithubRequest(fetch, resolveGithubToken, APP_NAME),
    uploadAsset: createGithubAssetUpload(fetch, resolveGithubToken, APP_NAME),
    resolveToken: resolveGithubToken,
    repository: stateRepository,
    onProgress: (run) => sendToEveryWindow('release:progress', run),
    onTicketsMoved: () => sendToEveryWindow('project-state:external-change'),
    now: Date.now
  })
  const trustedProjectPath = (event: Electron.IpcMainInvokeEvent, projectPath: unknown) => {
    assertTrustedSender(event)
    if (typeof projectPath !== 'string') throw new Error('Invalid project path.')
    return assertScannedProjectPath(stateRepository, projectPath)
  }
  ipcMain.handle('release:status', (event, projectPath: unknown) => releases.status(trustedProjectPath(event, projectPath)))
  ipcMain.handle('release:check', (event, projectPath: unknown) => releases.check(trustedProjectPath(event, projectPath)))
  ipcMain.handle('release:run', (event, projectPath: unknown, checkId: unknown) => {
    const trustedPath = trustedProjectPath(event, projectPath)
    if (typeof checkId !== 'string') throw new Error('Invalid release check.')
    void releases.start(trustedPath, checkId)
  })
}

const registerIpc = () => {
  registerReleaseIpc()
  ipcMain.handle('page-find:search', (event, text: unknown, forward: unknown, newSession: unknown) => {
    assertTrustedSender(event)
    if (typeof text !== 'string' || !text) return
    event.sender.findInPage(text, { forward: forward !== false, findNext: newSession !== false })
  })
  ipcMain.handle('page-find:stop', (event) => {
    assertTrustedSender(event)
    event.sender.stopFindInPage('keepSelection')
  })

  ipcMain.handle('app:active-space', (event) => {
    assertTrustedSender(event)
    return readActiveSpaceId()
  })

  ipcMain.handle('theme:set-native', (event, type: unknown) => {
    assertTrustedSender(event)
    if (type !== 'light' && type !== 'dark') throw new Error('Invalid theme type.')
    // Drives the macOS traffic-light glyph contrast so the controls stay legible
    // against dark themes; the strip color itself is handled in renderer CSS.
    nativeTheme.themeSource = type
  })

  ipcMain.handle('models:detected', (event) => {
    assertTrustedSender(event)
    return modelDetection ?? refreshModelDetection()
  })
  ipcMain.handle('models:refresh', (event) => {
    assertTrustedSender(event)
    return refreshModelDetection()
  })
  ipcMain.handle('api-keys:status', (event) => {
    assertTrustedSender(event)
    return apiKeys.statuses()
  })
  ipcMain.handle('api-keys:set', (event, provider: unknown, key: unknown) => {
    assertTrustedSender(event)
    if (!isApiKeyProvider(provider) || typeof key !== 'string') throw new Error('Invalid API key.')
    apiKeys.set(provider, key)
    return apiKeys.statuses()
  })
  ipcMain.handle('api-keys:clear', (event, provider: unknown) => {
    assertTrustedSender(event)
    if (!isApiKeyProvider(provider)) throw new Error('Invalid API key provider.')
    apiKeys.clear(provider)
    return apiKeys.statuses()
  })

  // Electron-only: the web build picks files in the browser and sends their bytes.
  ipcMain.handle('ticket-images:pick', async (event, payload: unknown) => {
    assertTrustedSender(event)
    const { ticketId } = (payload ?? {}) as { ticketId?: unknown }
    if (typeof ticketId !== 'string') throw new Error('Invalid ticket image payload.')
    const owner = BrowserWindow.fromWebContents(event.sender)
    const options = {
      title: 'Attach files',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Attachments', extensions: ATTACHMENT_EXTENSIONS }]
    } satisfies Electron.OpenDialogOptions
    const result = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options)
    if (result.canceled) return []
    return addTicketImages(attachmentsRoot, ticketId, result.filePaths)
  })

  const handlers = createIpcHandlers({
    homeDirectory: app.getPath('home'),
    attachmentsRoot,
    startedAt: APP_STARTED_AT,
    databasePath,
    tabExitMarkerDirectory: path.join(app.getPath('userData'), 'tab-exits'),
    pickDirectory: async (caller) => {
      const options = {
        title: 'Choose a project folder',
        properties: ['openDirectory', 'createDirectory']
      } satisfies Electron.OpenDialogOptions
      const owner = windowOf(caller)
      const result = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options)
      if (result.canceled || result.filePaths.length === 0) return null
      return result.filePaths[0]
    },
    keepCallerWindowInFront: async (caller, launch) => {
      const callerWindow = windowOf(caller)
      const pinnedWindow = callerWindow?.isFocused() ? callerWindow : null
      pinnedWindow?.setAlwaysOnTop(true)
      try {
        return await launch()
      } finally {
        if (pinnedWindow && !pinnedWindow.isDestroyed()) pinnedWindow.setAlwaysOnTop(false)
      }
    },
    writeClipboard: (text) => clipboard.writeText(text),
    openPath: (folderPath) => shell.openPath(folderPath),
    pickSavePath: async (defaultName, format, caller) => {
      const options = {
        title: 'Save report',
        defaultPath: path.join(app.getPath('downloads'), defaultName),
        filters: [{ name: format.toUpperCase(), extensions: [format] }]
      } satisfies Electron.SaveDialogOptions
      const owner = windowOf(caller)
      const result = owner ? await dialog.showSaveDialog(owner, options) : await dialog.showSaveDialog(options)
      return result.canceled || !result.filePath ? null : result.filePath
    },
    renderPdf: async (html) => {
      const reportWindow = new BrowserWindow({
        show: false,
        width: 900,
        height: 1200,
        webPreferences: { javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false }
      })
      const reportDirectory = mkdtempSync(path.join(os.tmpdir(), 'project999-report-'))
      const reportHtmlPath = path.join(reportDirectory, 'report.html')
      try {
        writeFileSync(reportHtmlPath, html, 'utf8')
        await reportWindow.loadFile(reportHtmlPath)
        return await reportWindow.webContents.printToPDF({ printBackground: true, pageSize: 'Letter' })
      } finally {
        reportWindow.destroy()
        rmSync(reportDirectory, { recursive: true, force: true })
      }
    },
    trashItem: (targetPath) => shell.trashItem(targetPath)
  })

  for (const channel of IPC_CHANNELS) {
    const handler = handlers[channel]
    ipcMain.handle(channel, (event, payload: unknown) => {
      assertTrustedSender(event)
      const sender = event.sender
      const sendIfOpen = (channel: string, message: unknown) => {
        if (!sender.isDestroyed()) sender.send(channel, message)
      }
      const context: CallContext = {
        repository: repositoryOf(sender),
        onAgentRetry: (notice) => sendIfOpen('ticket:agent-retry', notice),
        onScanProgress: (progress) => sendIfOpen('projects:scan-progress', progress),
        onPageGone: (listener) => watchPageGone(sender, listener)
      }
      return handler(payload, context)
    })
  }
}

app.whenReady().then(async () => {
  app.dock?.setIcon(getIconPath())
  app.setAboutPanelOptions({ applicationName: APP_NAME, iconPath: getIconPath() })
  configureApplicationMenu()
  const userDataPath = app.getPath('userData')
  try {
    stateRepository = new StateRepository(userDataPath)
  } catch (error) {
    // Without this the rejection is swallowed by whenReady: no window, the app
    // just sits in the Dock. Recovery stays manual — never move the user's file.
    const reason = error instanceof Error ? error.message : String(error)
    dialog.showErrorBox(
      `${APP_NAME} could not open its database`,
      `${databasePath}\n\n${reason}\n\nThe file was left untouched. The app will quit; move the file aside to start fresh, or restore a backup, then reopen it.`
    )
    app.quit()
    return
  }
  registerIpc()
  void refreshModelDetection()
  protocol.handle(TICKET_IMAGE_SCHEME, (request) => {
    const requestUrl = new URL(request.url)
    const encodedPath = requestUrl.pathname.slice(1)
    const requestedPath = decodeURIComponent(encodedPath)
    const imagePath = resolveAttachmentPath(attachmentsRoot, requestedPath)
    if (!imagePath) return new Response(null, { status: 404 })
    return net.fetch(pathToFileURL(imagePath).toString())
  })
  await createWindow()

  setInterval(() => {
    for (const [webContents, repository] of windowRepositories) {
      if (!webContents.isDestroyed() && repository.hasExternalChanges()) webContents.send('project-state:external-change')
    }
  }, EXTERNAL_CHANGE_POLL_MS)

  // ponytail: electron-updater's defaults already download in the background
  // and swap the app in on quit, with a native notification once it lands.
  // Add a restart-now prompt if waiting for the next quit proves too slow.
  if (app.isPackaged) startUpdateCheck(electronUpdater.autoUpdater)

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) await createWindow()
  })
})

let hasStoppedReleaseCommands = false
app.on('will-quit', (event) => {
  if (hasStoppedReleaseCommands || !isReleaseCommandRunning()) return
  event.preventDefault()
  hasStoppedReleaseCommands = true
  void stopReleaseCommands().then(() => app.quit(), () => app.quit())
})

app.on('window-all-closed', () => {
  // Dev quits on last-window close so concurrently can stop vite and free its port.
  if (devServerUrl || process.platform !== 'darwin') app.quit()
})
