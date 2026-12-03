import { describe, expect, it } from 'vitest'

import { compileSucceeded } from './dev-electron.mjs'

describe('compileSucceeded', () => {
  it('is true for a clean watch compile', () => {
    expect(compileSucceeded('10:02:11 PM - Found 0 errors. Watching for file changes.')).toBe(true)
  })

  it.each([
    '10:02:11 PM - Found 1 error. Watching for file changes.',
    '10:02:11 PM - Found 12 errors. Watching for file changes.'
  ])('is false when tsc reports errors: %s', (tscLine) => {
    expect(compileSucceeded(tscLine)).toBe(false)
  })

  it.each([
    '10:02:09 PM - File change detected. Starting incremental compilation...',
    "electron/main.ts(3,1): error TS2304: Cannot find name 'x'."
  ])('is null for lines that are not a compile summary: %s', (tscLine) => {
    expect(compileSucceeded(tscLine)).toBe(null)
  })
})
