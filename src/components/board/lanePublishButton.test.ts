import { describe, expect, it } from 'vitest'

import { lanePublishButton } from './lanePublishButton'
import { formatDateTime } from './boardFormat'

describe('lanePublishButton', () => {
  const publishedAt = '2026-12-01T10:00:00.000Z'
  const link = { storeEntryId: 'entry', publishedAt, updatePending: false }

  it('offers Publish on an unlinked lane', () => {
    expect(lanePublishButton(undefined, false)).toEqual({
      label: 'Publish',
      disabled: false,
      title: 'Copy this lane and its prompts to the Swimlane Store and link it'
    })
  })

  it('offers Republish on a linked lane, with the last published time', () => {
    const button = lanePublishButton(link, false)
    expect(button).toMatchObject({ label: 'Republish', disabled: false })
    expect(button.title).toBe(`Published ${formatDateTime(publishedAt)}. Publish again to update the store copy for every linked board.`)
  })

  it('is disabled while a typed prompt is unsaved', () => {
    expect(lanePublishButton(undefined, true)).toEqual({ label: 'Publish', disabled: true, title: "Save this lane's edits first" })
    expect(lanePublishButton(link, true)).toMatchObject({ label: 'Republish', disabled: true, title: "Save this lane's edits first" })
  })

  it('is disabled while a store update waits', () => {
    const button = lanePublishButton({ ...link, updatePending: true }, false)
    expect(button).toMatchObject({ label: 'Republish', disabled: true })
    expect(button.title).toContain('Get the update first.')
  })
})
