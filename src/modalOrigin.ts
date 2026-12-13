const MODAL_TRIGGER_SELECTOR = 'button, a, [role=button], summary, article.ticket'
const ORIGIN_FRESHNESS_MS = 500

interface ClickOrigin {
  x: number
  y: number
  clickedAt: number
}

let lastClickOrigin: ClickOrigin | null = null

const centreOf = (rect: DOMRect) => ({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 })

export const recordClickOrigin = (event: MouseEvent) => {
  const trigger = (event.target as Element | null)?.closest?.(MODAL_TRIGGER_SELECTOR)
  if (!trigger) {
    lastClickOrigin = null
    return
  }
  const triggerCentre = centreOf(trigger.getBoundingClientRect())
  lastClickOrigin = { ...triggerCentre, clickedAt: performance.now() }
}

const freshClickOrigin = () => {
  if (!lastClickOrigin) return null
  const ageMs = performance.now() - lastClickOrigin.clickedAt
  return ageMs < ORIGIN_FRESHNESS_MS ? lastClickOrigin : null
}

const jumpWithoutTransition = (element: HTMLElement, applyStyle: () => void) => {
  element.style.transition = 'none'
  applyStyle()
  void element.offsetWidth
  element.style.transition = ''
}

export const growModalFromClickOrigin = (backdrop: Element) => {
  const modal = backdrop.querySelector<HTMLElement>(':scope > .modal')
  const origin = freshClickOrigin()
  if (!modal || !origin) return
  const modalCentre = centreOf(modal.getBoundingClientRect())
  const backdropStyle = (backdrop as HTMLElement).style
  jumpWithoutTransition(modal, () => {
    backdropStyle.setProperty('--modal-origin-x', `${origin.x - modalCentre.x}px`)
    backdropStyle.setProperty('--modal-origin-y', `${origin.y - modalCentre.y}px`)
  })
}

export const installClickOriginTracking = () => document.addEventListener('click', recordClickOrigin, true)
