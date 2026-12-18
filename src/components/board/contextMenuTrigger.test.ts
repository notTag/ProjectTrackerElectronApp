// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { laneMenuPoint } from './contextMenuTrigger'

const rightClickOn = (target: Element) => {
  const event = new MouseEvent('contextmenu', { clientX: 40, clientY: 60 })
  Object.defineProperty(event, 'target', { value: target })
  return event
}

describe('laneMenuPoint', () => {
  it('opens at the cursor on lane space', () => {
    const heading = document.createElement('header')
    expect(laneMenuPoint(rightClickOn(heading))).toEqual({ x: 40, y: 60 })
  })

  it('ignores right-clicks that come from a ticket card', () => {
    const card = document.createElement('article')
    card.className = 'ticket'
    const cardTitle = card.appendChild(document.createElement('span'))
    expect(laneMenuPoint(rightClickOn(cardTitle))).toBeNull()
  })
})
