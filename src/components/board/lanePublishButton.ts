import type { LaneStoreLink } from '@/shared/projectTypes'
import { formatDateTime } from './boardFormat'

export interface LanePublishButton {
  label: 'Publish' | 'Republish'
  disabled: boolean
  title: string
}

export const lanePublishButton = (link: LaneStoreLink | undefined, hasUnsavedEdits: boolean): LanePublishButton => {
  const label = link ? 'Republish' : 'Publish'
  if (hasUnsavedEdits) return { label, disabled: true, title: "Save this lane's edits first" }
  if (link?.updatePending) {
    return { label, disabled: true, title: `The store has a newer version (${formatDateTime(link.publishedAt)}). Get the update first.` }
  }
  const title = link
    ? `Published ${formatDateTime(link.publishedAt)}. Publish again to update the store copy for every linked board.`
    : 'Copy this lane and its prompts to the Swimlane Store and link it'
  return { label, disabled: false, title }
}
