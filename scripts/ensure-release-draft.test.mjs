import { describe, expect, it } from 'vitest'

import { releaseDraftAction } from './ensure-release-draft.mjs'

const draft = (tagName) => ({ tag_name: tagName, draft: true })
const published = (tagName) => ({ tag_name: tagName, draft: false })

describe('releaseDraftAction', () => {
  it.each([
    ['a draft tagged v<version>', [draft('v1.2.3')], 'reuse-draft'],
    ['a draft tagged with the bare version', [draft('1.2.3')], 'reuse-draft'],
    ['a published release listed before a draft', [published('1.2.3'), draft('v1.2.3')], 'already-published'],
    ['a published release for the tag', [published('v1.2.3')], 'already-published'],
    ['releases for other tags only', [draft('v1.2.2'), published('v1.2.30')], 'create-draft'],
    ['no releases', [], 'create-draft']
  ])('given %s', (_name, releases, action) => {
    expect(releaseDraftAction(releases, '1.2.3')).toBe(action)
  })
})
