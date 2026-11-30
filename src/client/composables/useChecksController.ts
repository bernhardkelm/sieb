import { onMounted, type Ref } from 'vue'

import { useCheckPanels, type CheckPanels } from '@/composables/useCheckPanels'
import { useCheckRows, type CheckRows } from '@/composables/useCheckRows'
import { useHintActions } from '@/composables/useHintActions'
import { useListCursor, type ListCursor } from '@/composables/useListCursor'
import { listActionFor } from '@/keyboard/listKeymap'
import { rowByKey } from '@/keyboard/revealRow'
import { checkIdOfRowKey, checkRowKey } from '@/keyboard/rowKey'
import { useCheckHistoryStore } from '@/stores/checkHistoryStore'

export interface ChecksController extends Omit<CheckRows, 'keys'> {
  currentKey: Ref<string | null>
  panels: CheckPanels
  select: (key: string) => void
  resetSort: () => Promise<void>
}

/**
 * Drives the history of the Checks page on the shared list cursor: j and k move, Enter, Space or o
 * opens the cursor check in the check panel, which then follows the cursor, Escape closes the
 * topmost panel, / focuses the search.
 * @param {() => void} focusSearch - Focuses the search input
 * @param {() => boolean} paused - Whether a dialog of the view holds the keys
 * @returns {ChecksController} - Rows, cursor and panel of the view
 */
export const useChecksController = (
  focusSearch: () => void,
  paused: () => boolean,
): ChecksController => {
  const history = useCheckHistoryStore()
  const { keys, ...rows } = useCheckRows()
  const panels = useCheckPanels(() => cursor.refocus())

  /**
   * Opens the check of a row.
   * @param {string | null} key - Row key
   * @returns {boolean} - Whether there was a check to open
   */
  const activate = (key: string | null): boolean => {
    const id = checkIdOfRowKey(key)

    if (id !== null) {
      void panels.open(id)
    }

    return id !== null
  }

  const cursor: ListCursor<string> = useListCursor<string>({
    keys,
    panel: panels.panel,
    entryIdOf: checkIdOfRowKey,
    keyOfEntry: checkRowKey,
    rowOf: rowByKey,
    paused,
    quietStart: true,
    handleKey: (event, scope) => {
      switch (listActionFor(event, scope)) {
        case 'activate':
          return activate(cursor.currentKey.value)
        case 'close':
          return panels.closeTop()
        case 'search':
          focusSearch()
          return true
      }

      return false
    },
  })

  useHintActions({ search: { run: focusSearch } }, cursor.refocus)

  /**
   * Puts the cursor on a clicked row and opens its check.
   * @param {string} key - Row key
   * @returns {void}
   */
  const select = (key: string): void => {
    cursor.currentKey.value = key
    activate(key)
  }

  /**
   * Returns to the default order and focuses the cursor row, as the reset button disappears.
   * @returns {Promise<void>} - Resolves once focused
   */
  const resetSort = async (): Promise<void> => {
    await rows.sort.set(null)
    await cursor.refocus()
  }

  onMounted(() => {
    void history.ensureLoaded()
  })

  return { ...rows, currentKey: cursor.currentKey, panels, select, resetSort }
}
