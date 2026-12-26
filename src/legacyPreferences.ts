const PREFERENCE_NAMES = ['theme', 'open-in', 'modal-widths', 'ui-demo']

export const copyLegacyPreferences = (storage: Pick<Storage, 'getItem' | 'setItem'>) => {
  for (const name of PREFERENCE_NAMES) {
    const legacyValue = storage.getItem(`project-tracker-${name}`)
    const isAlreadyCopied = storage.getItem(`project999-${name}`) !== null
    if (legacyValue !== null && !isAlreadyCopied) storage.setItem(`project999-${name}`, legacyValue)
  }
}

try {
  copyLegacyPreferences(localStorage)
} catch {
  console.warn('Saved display preferences are unavailable.')
}
