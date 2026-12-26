/**
 * Local web server for the browser build: serves out/web and carries every
 * IPC_CHANNELS call as `POST /api/invoke/<channel>`, handled by the same
 * createIpcHandlers the desktop app uses. Outside changes and agent retries
 * are pushed over Server-Sent Events (`GET /api/events?client=<id>`).
 *
 * Local only. The handlers can launch terminals and agents, so the request
 * guard (Host + Origin + JSON content type) is the security boundary: it stops
 * other websites and DNS-rebinding pages from driving those launches.
 */
import { execFile } from 'node:child_process'
import { createReadStream, statSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { homedir } from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { APP_NAME, EXTERNAL_CHANGE_POLL_MS, createIpcHandlers, type IpcHandler } from '../ipcHandlers.js'
import { appVariable } from '../legacyNames.js'
import { DATABASE_FILE_NAME, StateRepository } from '../storage/stateRepository.js'
import { attachmentsRootOf, resolveAttachmentPath } from '../ticketImages.js'
import { assertDatabaseRenamed, migrateLegacyUserData } from '../userDataMigration.js'
import { IPC_CHANNELS, type IpcChannel } from '../../src/shared/bridgeApi.js'
import { isUuid, type AgentRetryEvent } from '../../src/shared/projectTypes.js'

export const DEFAULT_WEB_PORT = 5174
const LISTEN_HOST = '127.0.0.1'
const MAX_BODY_BYTES = 140 * 1024 * 1024
// EventSource reconnects on its own after a blip (sleep/wake, server hiccup);
// keep the tab's repository and diff baseline, and its running scan, across
// that. Also how long a client that never opens a stream lives.
const CLIENT_GRACE_MS = 30_000

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.mp4': 'video/mp4',
  '.pdf': 'application/pdf',
  '.md': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.log': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.woff2': 'font/woff2'
}

const SECURITY_HEADERS = {
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  // Other sites can't even embed a response (e.g. an attachment as <img>).
  'Cross-Origin-Resource-Policy': 'same-origin'
}

// One repository per browser tab (D1 in docs/prd/t85-web-app-parity.md): each
// keeps its own diff baseline and data_version, so a stale tab's save can't
// write old field values over another tab's edits, and tab A's writes show up
// as outside changes in tab B exactly like the desktop app's do.
interface Client {
  repository: StateRepository
  streams: Set<ServerResponse>
  // Fired when the client is dropped: no event stream for CLIENT_GRACE_MS.
  pageGoneListeners: Set<() => void>
  closeTimer?: ReturnType<typeof setTimeout>
}

export interface WebServerOptions {
  userDataPath: string
  staticDirectory: string
  port: number
  // Injected so tests never open a real folder chooser.
  pickDirectory?: () => Promise<string | null>
}

export interface RunningWebServer {
  server: Server
  url: string
  close(): Promise<void>
}

const runFile = (bin: string, args: string[], input?: string, timeout = 0) =>
  new Promise<string>((resolve, reject) => {
    const child = execFile(bin, args, { timeout }, (error, stdout, stderr) =>
      error ? reject(Object.assign(error, { stderr })) : resolve(stdout.trim())
    )
    if (input !== undefined) child.stdin?.end(input)
  })

const FINDER_TRASH_TIMEOUT_MS = 30_000

const moveToTrashWithFinder = async (targetPath: string) => {
  const script = ['on run argv', 'tell application "Finder" to delete (POSIX file (item 1 of argv) as alias)', 'end run']
  const scriptArguments = script.flatMap((line) => ['-e', line])
  await runFile('osascript', [...scriptArguments, targetPath], undefined, FINDER_TRASH_TIMEOUT_MS)
}

// The browser can't hand back an absolute folder path, so the server asks
// macOS. Exit 1 with -128 is the user pressing Cancel.
const chooseFolderWithOsascript = async () => {
  const script = 'POSIX path of (choose folder with prompt "Choose a project folder")'
  try {
    return await runFile('osascript', ['-e', script])
  } catch (error) {
    const stderr = String((error as { stderr?: unknown }).stderr ?? '')
    if (stderr.includes('-128')) return null
    throw error
  }
}

const sendJson = (response: ServerResponse, status: number, body: unknown) => {
  response.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': 'application/json' })
  response.end(JSON.stringify(body))
}

const reject = (response: ServerResponse, status: number, message: string) => sendJson(response, status, { error: message })

// An oversized body is drained rather than the socket destroyed, so the client
// gets the 400 and its message instead of a bare network error.
const readBody = (request: IncomingMessage) =>
  new Promise<string>((resolve, rejectBody) => {
    const chunks: Buffer[] = []
    let size = 0
    request.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size <= MAX_BODY_BYTES) chunks.push(chunk)
    })
    request.on('end', () => {
      if (size > MAX_BODY_BYTES) return rejectBody(new Error('Request body too large.'))
      resolve(Buffer.concat(chunks).toString('utf8'))
    })
    request.on('error', rejectBody)
  })

const isIpcChannel = (value: string): value is IpcChannel => (IPC_CHANNELS as readonly string[]).includes(value)

export const startWebServer = async (options: WebServerOptions): Promise<RunningWebServer> => {
  const databasePath = path.join(options.userDataPath, DATABASE_FILE_NAME)
  // Fail fast on a database that won't open, before any tab connects.
  try {
    new StateRepository(options.userDataPath).close()
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    throw new Error(
      `${APP_NAME} could not open its database\n${databasePath}\n\n${reason}\n\nThe file was left untouched. Move it aside to start fresh, or restore a backup.`
    )
  }

  const attachmentsRoot = attachmentsRootOf(options.userDataPath)
  const handlers: Record<IpcChannel, IpcHandler> = createIpcHandlers({
    homeDirectory: homedir(),
    attachmentsRoot,
    startedAt: new Date().toISOString(),
    databasePath,
    tabExitMarkerDirectory: path.join(options.userDataPath, 'tab-exits'),
    pickDirectory: options.pickDirectory ?? chooseFolderWithOsascript,
    writeClipboard: async (text) => {
      await runFile('pbcopy', [], text)
    },
    // Same contract as shell.openPath: an error message, empty on success.
    openPath: async (targetPath) => {
      try {
        await runFile('open', [targetPath])
        return ''
      } catch (error) {
        return error instanceof Error ? error.message : String(error)
      }
    },
    trashItem: moveToTrashWithFinder
  })

  const clients = new Map<string, Client>()
  const staticRoot = path.resolve(options.staticDirectory)
  let allowedHosts = new Set<string>()
  let allowedOrigins = new Set<string>()

  const dropClient = (clientId: string) => {
    const client = clients.get(clientId)
    if (!client || client.streams.size > 0) return
    clearTimeout(client.closeTimer)
    for (const listener of client.pageGoneListeners) listener()
    client.repository.close()
    clients.delete(clientId)
  }

  const scheduleDrop = (clientId: string, client: Client) => {
    clearTimeout(client.closeTimer)
    client.closeTimer = setTimeout(() => dropClient(clientId), CLIENT_GRACE_MS)
  }

  // Armed for drop from birth, so a client that never opens an event stream
  // (a late fetch from a closing tab, a script) doesn't keep its DB handle forever.
  const clientFor = (clientId: string) => {
    let client = clients.get(clientId)
    if (!client) {
      client = { repository: new StateRepository(options.userDataPath), streams: new Set(), pageGoneListeners: new Set() }
      clients.set(clientId, client)
      scheduleDrop(clientId, client)
    }
    return client
  }

  const pushEvent = (client: Client, event: string, data: unknown = {}) => {
    const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
    for (const stream of client.streams) stream.write(frame)
  }

  // Host blocks DNS rebinding (evil.example resolving to 127.0.0.1 still sends
  // its own name as Host). Origin blocks other sites; browsers send it on every
  // cross-origin request and on same-origin POSTs. Requiring a JSON content
  // type forces a CORS preflight, which this server never approves.
  const passesGuard = (request: IncomingMessage) => {
    if (!allowedHosts.has(request.headers.host ?? '')) return false
    const origin = request.headers.origin
    if (origin !== undefined && !allowedOrigins.has(origin)) return false
    if (request.method !== 'POST') return true
    const contentType = request.headers['content-type'] ?? ''
    return origin !== undefined && contentType.split(';')[0].trim() === 'application/json'
  }

  const clientIdOf = (value: string | string[] | null | undefined) =>
    typeof value === 'string' && isUuid(value) ? value : undefined

  const handleInvoke = async (request: IncomingMessage, response: ServerResponse, channel: string) => {
    if (!isIpcChannel(channel)) return reject(response, 404, `Unknown channel: ${channel}`)
    const clientId = clientIdOf(request.headers['x-client-id'])
    if (!clientId) return reject(response, 400, 'Missing or invalid X-Client-Id header.')

    let payload: unknown
    try {
      const body = await readBody(request)
      payload = body ? JSON.parse(body) : undefined
    } catch (error) {
      return reject(response, 400, error instanceof Error ? error.message : String(error))
    }

    const client = clientFor(clientId)
    // A repository made after a server restart or a drop has no baseline, and a
    // baseline-less saveState writes every row the tab holds, reverting whatever
    // others changed since. Make the tab re-read instead.
    if (channel === 'project-state:save' && !client.repository.hasBaseline) {
      return reject(response, 409, 'The web server restarted since this page loaded. Reload the page.')
    }
    try {
      const result = await handlers[channel](payload, {
        repository: client.repository,
        onAgentRetry: (notice: AgentRetryEvent) => pushEvent(client, 'agent-retry', notice),
        onScanProgress: (progress) => pushEvent(client, 'scan-progress', progress),
        onPageGone: (listener) => {
          client.pageGoneListeners.add(listener)
          return () => client.pageGoneListeners.delete(listener)
        }
      })
      // undefined has no JSON form; void handlers answer { } and the bridge reads undefined.
      sendJson(response, 200, result === undefined ? {} : { result })
    } catch (error) {
      reject(response, 500, error instanceof Error ? error.message : String(error))
    }
  }

  const handleEvents = (request: IncomingMessage, response: ServerResponse, clientId: string | undefined) => {
    if (!clientId) return reject(response, 400, 'Missing or invalid client id.')
    const client = clientFor(clientId)
    clearTimeout(client.closeTimer)
    response.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive'
    })
    response.write(': connected\n\n')
    client.streams.add(response)
    request.on('close', () => {
      client.streams.delete(response)
      // close() already tore the client down.
      const isLiveClient = clients.get(clientId) === client
      if (isLiveClient && client.streams.size === 0) scheduleDrop(clientId, client)
    })
  }

  const decodedPath = (urlPath: string) => {
    try {
      return decodeURIComponent(urlPath)
    } catch {
      return undefined
    }
  }

  const sendFile = (response: ServerResponse, filePath: string | null) => {
    const isFile = filePath !== null && statSync(filePath, { throwIfNoEntry: false })?.isFile()
    if (!isFile) return reject(response, 404, 'Not found.')
    const contentType = CONTENT_TYPES[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream'
    response.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': contentType })
    createReadStream(filePath).pipe(response)
  }

  const serveStatic = (response: ServerResponse, urlPath: string) => {
    // A bad %-escape throws, and a throw here would take the whole server down.
    const decoded = decodedPath(urlPath)
    if (decoded === undefined) return reject(response, 400, 'Malformed path.')
    const relativePath = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '')
    const filePath = path.resolve(staticRoot, relativePath)
    const isInsideRoot = filePath.startsWith(`${staticRoot}${path.sep}`)
    sendFile(response, isInsideRoot ? filePath : null)
  }

  // The web twin of Electron's ticket-image:// scheme, confined the same way.
  const serveTicketImage = (response: ServerResponse, encodedPath: string) => {
    const decoded = decodedPath(encodedPath)
    if (decoded === undefined) return reject(response, 400, 'Malformed path.')
    sendFile(response, resolveAttachmentPath(attachmentsRoot, decoded))
  }

  const server = createServer((request, response) => {
    if (!passesGuard(request)) return reject(response, 403, 'Forbidden.')
    const url = new URL(request.url ?? '/', 'http://localhost')
    const invokePrefix = '/api/invoke/'

    if (request.method === 'POST' && url.pathname.startsWith(invokePrefix)) {
      void handleInvoke(request, response, url.pathname.slice(invokePrefix.length))
      return
    }
    if (request.method === 'GET' && url.pathname === '/api/events') {
      return handleEvents(request, response, clientIdOf(url.searchParams.get('client')))
    }
    const ticketImagePrefix = '/api/ticket-image/'
    if (request.method === 'GET' && url.pathname.startsWith(ticketImagePrefix)) {
      return serveTicketImage(response, url.pathname.slice(ticketImagePrefix.length))
    }
    if (request.method === 'GET' && !url.pathname.startsWith('/api/')) return serveStatic(response, url.pathname)
    reject(response, 404, 'Not found.')
  })
  // An agent run (ticket:run-agent) holds its request open for minutes; Node's
  // default 300 s request timeout would cut it off. Local-only, so no limit.
  server.requestTimeout = 0

  await new Promise<void>((resolve, rejectListen) => {
    server.once('error', rejectListen)
    server.listen(options.port, LISTEN_HOST, () => {
      server.off('error', rejectListen)
      resolve()
    })
  })

  const { port } = server.address() as AddressInfo
  allowedHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`])
  allowedOrigins = new Set([...allowedHosts].map((host) => `http://${host}`))

  const poll = setInterval(() => {
    for (const client of clients.values()) {
      if (client.streams.size > 0 && client.repository.hasExternalChanges()) pushEvent(client, 'external-change')
    }
  }, EXTERNAL_CHANGE_POLL_MS)

  const close = async () => {
    clearInterval(poll)
    for (const client of clients.values()) {
      for (const stream of client.streams) stream.end()
      client.streams.clear()
      clearTimeout(client.closeTimer)
      client.repository.close()
    }
    clients.clear()
    server.closeAllConnections()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }

  return { server, url: `http://${LISTEN_HOST}:${port}`, close }
}

const userDataPathFromEnv = () => {
  const override = appVariable(process.env, 'USER_DATA')
  if (override) {
    const overridePath = path.resolve(override)
    assertDatabaseRenamed(overridePath)
    return overridePath
  }
  const userDataPath = path.join(homedir(), 'Library', 'Application Support', APP_NAME)
  migrateLegacyUserData(userDataPath, false)
  return userDataPath
}

const runFromCommandLine = async () => {
  const portSetting = appVariable(process.env, 'WEB_PORT')
  const port = portSetting ? Number(portSetting) : DEFAULT_WEB_PORT
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error(`PROJECT999_WEB_PORT must be a port number, got "${portSetting}".`)
    process.exit(1)
  }
  // out/main/electron/web/server.js → <repo>/out/web
  const staticDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../web')
  try {
    const running = await startWebServer({ userDataPath: userDataPathFromEnv(), staticDirectory, port })
    console.log(`${APP_NAME} web app: ${running.url}`)
  } catch (error) {
    const isPortTaken = (error as NodeJS.ErrnoException).code === 'EADDRINUSE'
    const message = isPortTaken
      ? `Port ${port} is already in use. Stop whatever is on it, or set PROJECT999_WEB_PORT.`
      : error instanceof Error ? error.message : String(error)
    console.error(message)
    process.exit(1)
  }
}

const isEntryPoint = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href
if (isEntryPoint) void runFromCommandLine()
