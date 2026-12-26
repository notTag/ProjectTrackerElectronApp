import { describe, expect, it } from 'vitest'

import { isLiveUserData, isTestInstance, originSpaceIdFrom } from './testInstance'

describe('test instance environment', () => {
  it('is a test instance only when the flag is 1', () => {
    expect(isTestInstance({ PROJECT999_TEST_INSTANCE: '1' })).toBe(true)
    expect(isTestInstance({ PROJECT999_TEST_INSTANCE: 'true' })).toBe(false)
    expect(isTestInstance({})).toBe(false)
  })

  it.each([
    ['36', 36],
    [undefined, null],
    ['', null],
    ['none', null],
    ['0', null],
    ['-4', null],
    ['4.5', null]
  ])('reads origin Space %j as %j', (value, expected) => {
    expect(originSpaceIdFrom({ PROJECT999_ORIGIN_SPACE: value })).toBe(expected)
  })
})

describe('isLiveUserData', () => {
  const home = '/Users/someone'

  it('flags the real userData folder, however it is spelled', () => {
    expect(isLiveUserData('/Users/someone/Library/Application Support/Project999', home)).toBe(true)
    expect(isLiveUserData('/Users/someone/Library/Application Support/Project999/', home)).toBe(true)
    expect(isLiveUserData('/Users/someone/Library/../Library/Application Support/Project999', home)).toBe(true)
  })

  it('still flags the folder the app used before its rename', () => {
    expect(isLiveUserData('/Users/someone/Library/Application Support/Project Tracker', home)).toBe(true)
  })

  it('allows a scratch folder', () => {
    expect(isLiveUserData('/tmp/pt-test-app-x/userdata', home)).toBe(false)
  })
})
