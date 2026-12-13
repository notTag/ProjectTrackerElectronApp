import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

export type VisibleSpace = { spaceId: number; displayId: number | null }
export type SpaceSnapshot = { readable: boolean; activeSpaceId: number | null; visible: VisibleSpace[] }
export type WindowShowDecision = { show: false } | { show: true; displayId: number | null }

const execFileAsync = promisify(execFile)
const DESKTOP_SPACE_TYPE = 0
const NO_SPACES: SpaceSnapshot = { readable: false, activeSpaceId: null, visible: [] }

const LIVE_WINDOW_SERVER_SPACES_SCRIPT = `
ObjC.import("AppKit")
ObjC.bindFunction("CGSMainConnectionID", ["int", []])
ObjC.bindFunction("CGSGetActiveSpace", ["long long", ["int"]])
ObjC.bindFunction("CGSCopyManagedDisplaySpaces", ["id", ["int"]])
ObjC.bindFunction("CGDisplayCreateUUIDFromDisplayID", ["id", ["unsigned int"]])
const connection = $.CGSMainConnectionID()
const displayIdByUuid = {}
for (const screen of ObjC.unwrap($.NSScreen.screens)) {
  const displayId = ObjC.unwrap(screen.deviceDescription.objectForKey("NSScreenNumber"))
  const uuid = ObjC.unwrap($.CGDisplayCreateUUIDFromDisplayID(displayId).description).split(" ").pop()
  displayIdByUuid[uuid] = displayId
}
const displays = ObjC.deepUnwrap($.CGSCopyManagedDisplaySpaces(connection))
JSON.stringify({
  active: $.CGSGetActiveSpace(connection),
  visible: displays.map((display) => ({
    space: display["Current Space"].ManagedSpaceID,
    type: display["Current Space"].type,
    display: displayIdByUuid[display["Display Identifier"]] ?? null
  }))
})
`

type RawVisibleSpace = { space?: unknown; type?: unknown; display?: unknown }

const hasSpaceId = (raw: RawVisibleSpace) => Number.isInteger(raw.space)
const isDesktopSpace = (raw: RawVisibleSpace) => hasSpaceId(raw) && raw.type === DESKTOP_SPACE_TYPE

const toVisibleSpace = (raw: RawVisibleSpace): VisibleSpace => ({
  spaceId: raw.space as number,
  displayId: Number.isInteger(raw.display) ? (raw.display as number) : null
})

export const parseSpaceSnapshot = (text: string): SpaceSnapshot => {
  try {
    const raw = JSON.parse(text)
    const rawVisible: RawVisibleSpace[] = Array.isArray(raw?.visible) ? raw.visible : []
    const visible = rawVisible.filter(isDesktopSpace).map(toVisibleSpace)
    const activeSpaceId = Number(raw.active)
    const activeIsDesktop = visible.some((space) => space.spaceId === activeSpaceId)
    return { readable: rawVisible.some(hasSpaceId), activeSpaceId: activeIsDesktop ? activeSpaceId : null, visible }
  } catch {
    return NO_SPACES
  }
}

export const readSpaceSnapshot = async (): Promise<SpaceSnapshot> => {
  if (process.platform !== 'darwin') return NO_SPACES
  try {
    const { stdout } = await execFileAsync('osascript', ['-l', 'JavaScript', '-e', LIVE_WINDOW_SERVER_SPACES_SCRIPT], { timeout: 5000 })
    return parseSpaceSnapshot(stdout)
  } catch {
    return NO_SPACES
  }
}

export const readActiveSpaceId = async (): Promise<number | null> => (await readSpaceSnapshot()).activeSpaceId

export const decideWindowShow = (originSpaceId: number | null, snapshot: SpaceSnapshot): WindowShowDecision => {
  if (originSpaceId === null || !snapshot.readable) return { show: true, displayId: null }
  const origin = snapshot.visible.find((space) => space.spaceId === originSpaceId)
  return origin ? { show: true, displayId: origin.displayId } : { show: false }
}
