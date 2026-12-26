import path from 'node:path'

const LEGACY_APP_NAME = 'Project Tracker'
const LEGACY_FILE_PREFIX = 'project-tracker'
const FILE_PREFIX = 'project999'

export const LEGACY_DATABASE_FILE_NAME = `${LEGACY_FILE_PREFIX}.sqlite`

export const legacyUserDataPathBeside = (userDataPath: string) => path.join(path.dirname(userDataPath), LEGACY_APP_NAME)

export const renamedFromLegacy = (fileName: string) =>
  fileName.startsWith(LEGACY_FILE_PREFIX) ? `${FILE_PREFIX}${fileName.slice(LEGACY_FILE_PREFIX.length)}` : fileName

type AppVariable = 'USER_DATA' | 'WEB_PORT' | 'TEST_INSTANCE' | 'ORIGIN_SPACE'

export const appVariable = (env: NodeJS.ProcessEnv, name: AppVariable) =>
  env[`PROJECT999_${name}`] || env[`PROJECT_TRACKER_${name}`]
