<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

import InfoTip from '@/components/InfoTip.vue'
import { formatDate, formatDateTime, projectFolderName } from '@/components/board/boardFormat'
import { ipcErrorMessage } from '@/shared/ipcError'
import { useRowConfirm, type RowAction } from '@/components/rowConfirm'
import { laneFolderName, workflowBlockedTitle, type LaneStoreEntry, type LaneStoreVersion } from '@/shared/projectTypes'
import { useProjectsStore } from '@/stores/projects'

const props = defineProps<{ projectPath: string }>()

const STORE_INFO =
  'Publish a lane from its settings to share it with every project. Boards that add it stay linked: any of them can ' +
  'Republish, and the others pick up the change the next time they load or switch workflows. History keeps every published version.'
const DELETE_TITLE = 'Delete from the store and its history. Linked lanes keep their settings and prompts.'
const RESTORE_TITLE = 'Make this the store version. Linked boards pick it up on next load or workflow switch.'

const store = useProjectsStore()
const entries = computed(() => store.laneStoreEntries)
const board = computed(() => store.board(props.projectPath))
const boardLaneIds = computed(() => new Set(board.value.lanes.map((lane) => lane.id)))
const boardLaneFolders = computed(() => new Set(board.value.lanes.map((lane) => laneFolderName(lane.name))))
const runningItems = computed(() => store.boardRunningItems(props.projectPath))
const { start, cancel, pendingActionOf } = useRowConfirm()
const confirmButtonRef = ref<HTMLButtonElement[]>([])
const loadError = ref('')
const historyEntryId = ref<string | null>(null)
const history = ref<LaneStoreVersion[]>([])

const linkedLaneName = (entry: LaneStoreEntry): string | undefined => {
  const links = board.value.laneStoreLinks ?? {}
  const linkedLaneId = Object.keys(links).find((laneId) => links[laneId].storeEntryId === entry.id)
  return board.value.lanes.find((lane) => lane.id === linkedLaneId)?.name
}

const agentsBlockedReason = (action: 'Adding a lane' | 'Restore'): string =>
  runningItems.value.length > 0 ? workflowBlockedTitle(action, runningItems.value) : ''

const copyBlockedReason = (entry: LaneStoreEntry): string => {
  const agentsBlocked = agentsBlockedReason('Adding a lane')
  if (agentsBlocked) return agentsBlocked
  if (boardLaneIds.value.has(entry.laneId)) return 'Already in this workflow'
  const promptFolder = laneFolderName(entry.name)
  return boardLaneFolders.value.has(promptFolder) ? `Another lane here already uses the "${promptFolder}" prompt folder` : ''
}

const addBlockedReason = (entry: LaneStoreEntry): string => {
  const linkedName = linkedLaneName(entry)
  const linkedBlocked = linkedName ? `Already on this board as ${linkedName}` : ''
  return agentsBlockedReason('Adding a lane') || linkedBlocked || copyBlockedReason(entry)
}

const restoreBlockedReason = computed(() => agentsBlockedReason('Restore'))

const askToConfirm = async (rowId: string, action: RowAction) => {
  start(rowId, action)
  await nextTick()
  confirmButtonRef.value[0]?.focus()
}

const linkedBoardsLabel = (count: number) => (count === 1 ? 'linked to 1 board' : `linked to ${count} boards`)

const entryDetails = (entry: LaneStoreEntry) => ({
  summary: [projectFolderName(entry.originProjectPath), linkedBoardsLabel(entry.linkedBoardCount), `published ${formatDate(entry.updatedAt)}`]
    .filter(Boolean)
    .join(' · '),
  tooltip: [
    `Swimlane id: ${entry.id}`,
    `From: ${entry.originProjectPath || 'unknown board'}`,
    `Created: ${formatDateTime(entry.createdAt)}`,
    `Last published: ${formatDateTime(entry.updatedAt)}`
  ].join('\n')
})

const rows = computed(() =>
  entries.value.map((entry) => {
    const pendingAction = pendingActionOf(entry.id)
    const addBlocked = addBlockedReason(entry)
    const confirmBlocked = pendingAction === 'add' ? addBlocked : ''
    const details = entryDetails(entry)
    const historyOpen = historyEntryId.value === entry.id
    return { entry, details, pendingAction, addBlocked, confirmBlocked, historyOpen }
  })
)

const versionRows = (entry: LaneStoreEntry) =>
  history.value.map((version) => {
    const pendingAction = pendingActionOf(version.id)
    const addBlocked = copyBlockedReason(entry)
    const confirmBlocked = pendingAction === 'restore' ? restoreBlockedReason.value : pendingAction === 'add' ? addBlocked : ''
    return { version, pendingAction, addBlocked, confirmBlocked }
  })

const toggleHistory = async (entry: LaneStoreEntry) => {
  if (historyEntryId.value === entry.id) {
    historyEntryId.value = null
    return
  }
  historyEntryId.value = entry.id
  history.value = []
  await loadHistory(entry.id)
}

const loadHistory = async (entryId: string) => {
  try {
    const versions = await store.laneStoreHistory(entryId)
    if (historyEntryId.value === entryId) history.value = versions
  } catch (failure) {
    loadError.value = ipcErrorMessage(failure)
  }
}

const reloadOpenHistory = async () => {
  if (!historyEntryId.value) return
  const stillListed = entries.value.some((entry) => entry.id === historyEntryId.value)
  if (!stillListed) {
    historyEntryId.value = null
    return
  }
  await loadHistory(historyEntryId.value)
}

const confirmEntry = async (entry: LaneStoreEntry, action: RowAction) => {
  if (action === 'add' && addBlockedReason(entry)) return
  cancel()
  if (action === 'delete') await store.deleteLaneStoreEntry(props.projectPath, entry.id)
  else await store.addLaneFromStore(props.projectPath, entry.id)
  await reloadOpenHistory()
}

const confirmVersion = async (entry: LaneStoreEntry, version: LaneStoreVersion, action: RowAction) => {
  const blocked = action === 'restore' ? restoreBlockedReason.value : copyBlockedReason(entry)
  if (blocked) return
  cancel()
  if (action === 'restore') await store.restoreLaneStoreVersion(props.projectPath, entry.id, version.id)
  else await store.addLaneFromStore(props.projectPath, entry.id, version.id)
  await reloadOpenHistory()
}

const cancelOnOutsidePointer = (event: PointerEvent) => {
  const onConfirmButton = confirmButtonRef.value.some((button) => button.contains(event.target as Node))
  if (!onConfirmButton) cancel()
}

onBeforeUnmount(() => window.removeEventListener('pointerdown', cancelOnOutsidePointer))
onMounted(() => {
  window.addEventListener('pointerdown', cancelOnOutsidePointer)
  store.loadLaneStore().catch((failure: unknown) => {
    loadError.value = ipcErrorMessage(failure)
  })
})
</script>

<template>
  <section class="swimlane-store" aria-labelledby="swimlane-store-title">
    <h3 id="swimlane-store-title">Swimlane Store <InfoTip :text="STORE_INFO" /></h3>
    <p v-if="entries.length === 0" class="field-hint">
      No published swimlanes yet. Use Publish in a swimlane's settings.
    </p>
    <ul v-else class="swimlane-store-list">
      <template v-for="{ entry, details, pendingAction, addBlocked, confirmBlocked, historyOpen } in rows" :key="entry.id">
        <li class="swimlane-store-row">
          <span class="swimlane-store-name" :title="details.tooltip">
            {{ entry.name }}
            <span class="field-hint swimlane-store-origin">{{ details.summary }}</span>
          </span>
          <button
            class="secondary"
            :aria-expanded="historyOpen"
            :aria-label="`History of ${entry.name}`"
            title="Every published version of this lane"
            @click="toggleHistory(entry)"
          >
            History
          </button>
          <button
            v-if="pendingAction"
            ref="confirmButtonRef"
            class="secondary swimlane-store-button"
            :class="{ danger: pendingAction === 'delete' }"
            :aria-label="pendingAction === 'delete' ? `Confirm delete ${entry.name}` : `Confirm add ${entry.name}`"
            :title="confirmBlocked || (pendingAction === 'delete' ? DELETE_TITLE : 'Add to this workflow')"
            :disabled="Boolean(confirmBlocked)"
            @click="confirmEntry(entry, pendingAction)"
            @blur="cancel"
            @keydown.escape.stop="cancel"
          >
            ✓
          </button>
          <template v-else>
            <button
              class="secondary swimlane-store-button"
              :aria-label="`Delete ${entry.name} from the store`"
              :title="DELETE_TITLE"
              @click="askToConfirm(entry.id, 'delete')"
            >
              −
            </button>
            <button
              class="secondary swimlane-store-button"
              :aria-label="`Add ${entry.name} to this workflow`"
              :title="addBlocked || 'Add to this workflow'"
              :disabled="Boolean(addBlocked)"
              @click="askToConfirm(entry.id, 'add')"
            >
              +
            </button>
          </template>
        </li>
        <li v-if="historyOpen">
          <ul class="swimlane-store-history" :aria-label="`${entry.name} versions`">
            <li
              v-for="{ version, pendingAction: versionAction, addBlocked: copyBlocked, confirmBlocked: versionBlocked } in versionRows(entry)"
              :key="version.id"
              class="swimlane-store-row"
            >
              <span class="swimlane-store-name">
                {{ formatDateTime(version.publishedAt) }} · {{ version.publishedByName }}
                <span v-if="version.isCurrent" class="field-hint swimlane-store-origin">Current</span>
              </span>
              <button
                v-if="versionAction"
                ref="confirmButtonRef"
                class="secondary swimlane-store-button"
                :aria-label="versionAction === 'restore' ? 'Confirm restore' : 'Confirm add as new lane'"
                :title="versionBlocked || (versionAction === 'restore' ? RESTORE_TITLE : 'Add this version as a new, unlinked lane')"
                :disabled="Boolean(versionBlocked)"
                @click="confirmVersion(entry, version, versionAction)"
                @blur="cancel"
                @keydown.escape.stop="cancel"
              >
                ✓
              </button>
              <template v-else>
                <button
                  v-if="!version.isCurrent"
                  class="secondary"
                  :aria-label="`Restore version from ${formatDateTime(version.publishedAt)}`"
                  :title="restoreBlockedReason || RESTORE_TITLE"
                  :disabled="Boolean(restoreBlockedReason)"
                  @click="askToConfirm(version.id, 'restore')"
                >
                  Restore
                </button>
                <button
                  class="secondary"
                  :aria-label="`Add version from ${formatDateTime(version.publishedAt)} as a new lane`"
                  :title="copyBlocked || 'Add this version as a new, unlinked lane'"
                  :disabled="Boolean(copyBlocked)"
                  @click="askToConfirm(version.id, 'add')"
                >
                  Add as new lane
                </button>
              </template>
            </li>
          </ul>
        </li>
      </template>
    </ul>
    <span v-if="loadError" class="field-hint field-error">{{ loadError }}</span>
  </section>
</template>
