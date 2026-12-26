import { expect, it } from 'vitest'

import { copyLegacyPreferences } from './legacyPreferences'

it('copies old preferences once and never overwrites newer choices', () => {
  const stored = new Map([
    ['project-tracker-theme', 'old-theme'],
    ['project-tracker-open-in', 'warp'],
    ['project999-open-in', 'ghostty']
  ])
  const storage = {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value)
  }
  copyLegacyPreferences(storage)
  expect(stored.get('project999-theme')).toBe('old-theme')
  expect(stored.get('project999-open-in')).toBe('ghostty')
  expect(stored.has('project999-ui-demo')).toBe(false)
})
