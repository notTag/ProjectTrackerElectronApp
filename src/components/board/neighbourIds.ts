export type NeighbourIds = { previousId: string | null; nextId: string | null }

export const NO_NEIGHBOURS: NeighbourIds = { previousId: null, nextId: null }

export const neighbourIds = (orderedIds: string[], currentId: string | null): NeighbourIds => {
  const index = currentId === null ? -1 : orderedIds.indexOf(currentId)
  if (index < 0) return NO_NEIGHBOURS
  return { previousId: orderedIds[index - 1] ?? null, nextId: orderedIds[index + 1] ?? null }
}
