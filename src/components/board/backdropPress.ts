// click fires on the common ancestor of press + release, so dragging a resizable
// modal's edge and letting go over the backdrop would otherwise close the modal.
// One instance per modal: only one guarded modal is ever open at a time.
const isBackdropArea = (event: Event) => {
  const target = event.target as HTMLElement
  return target === event.currentTarget || 'backdrop' in target.dataset
}

export const useBackdropPress = () => {
  let pressStartedOnBackdrop = false

  const notePressTarget = (event: PointerEvent) => {
    const isEdgeResize = event.defaultPrevented
    pressStartedOnBackdrop = isBackdropArea(event) && !isEdgeResize
  }

  const closeIfPressStartedOnBackdrop = (event: MouseEvent, close: () => void) => {
    const startedOnBackdrop = pressStartedOnBackdrop
    pressStartedOnBackdrop = false
    if (startedOnBackdrop && isBackdropArea(event)) close()
  }

  return { notePressTarget, closeIfPressStartedOnBackdrop }
}
