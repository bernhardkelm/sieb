import { onScopeDispose, watch, type Ref } from 'vue'
import { isNavigationFailure, NavigationFailureType, useRouter } from 'vue-router'

import type { CursorPanel } from '@/composables/useCursorPanel'

export interface PanelFollowOptions<K> {
  panel: CursorPanel
  keys: Readonly<Ref<readonly K[]>>
  /** Entry the panel shows for a row, null for group rows */
  entryIdOf: (key: K) => number | null
  keyOfEntry: (id: number) => K
  /** Scrolls the cursor row into view, after the cursor moved to the panel finding */
  reveal?: () => void
}

export interface PanelFollow<K> {
  /** Lets the panel follow a cursor moved by key, given the cursor before the move */
  followKeyMove: (before: K | null) => void
}

/**
 * Couples a side panel and the cursor of a list. While the panel shows the cursor row, or the
 * cursor moved by key, the panel follows the cursor, so a decided row leaving the list hands
 * panel and cursor to the next row; an entry opened by link puts the cursor on its row once
 * listed and scrolls that row into view, and an empty cursor starts on the first row. A
 * cancelled navigation, such as one an unsaved draft kept, puts the cursor back on the panel row.
 * @param {Ref<K | null>} currentKey - Cursor row
 * @param {PanelFollowOptions<K>} options - Panel, rows and their entries
 * @returns {PanelFollow<K>} - Hook for key moves
 */
export const usePanelFollow = <K>(
  currentKey: Ref<K | null>,
  options: PanelFollowOptions<K>,
): PanelFollow<K> => {
  const { shownId, open } = options.panel
  const router = useRouter()
  let followOnChange = false

  /**
   * Puts the cursor on the row of the entry the panel shows.
   * @param {readonly K[]} keys - Listed rows
   * @returns {boolean} - Whether that entry is listed
   */
  const cursorToPanel = (keys: readonly K[]): boolean => {
    const key = shownId.value === null ? null : options.keyOfEntry(Number(shownId.value))

    if (key === null || !keys.includes(key)) {
      return false
    }

    if (currentKey.value !== key) {
      currentKey.value = key
      options.reveal?.()
    }

    return true
  }

  /**
   * Shows the cursor row in the panel while the panel is open on another entry.
   * @returns {void}
   */
  const followCursor = (): void => {
    const id = currentKey.value === null ? null : options.entryIdOf(currentKey.value)

    if (id !== null && shownId.value !== null && shownId.value !== String(id)) {
      void open(String(id))
    }
  }

  /**
   * Lets the panel follow through the cursor watcher, or at once when the cursor stayed at an
   * end of the list.
   * @param {K | null} before - Cursor before the move
   * @returns {void}
   */
  const followKeyMove = (before: K | null): void => {
    if (currentKey.value === before) {
      followCursor()
    } else {
      followOnChange = true
    }
  }

  watch(currentKey, (key, previous) => {
    const shown = previous === null ? null : options.entryIdOf(previous)
    const follow = followOnChange || (shown !== null && shownId.value === String(shown))

    followOnChange = false

    if (follow && key !== null) {
      followCursor()
    }
  })

  watch(
    [shownId, options.keys],
    ([, keys]) => {
      if (!cursorToPanel(keys) && currentKey.value === null && keys.length > 0) {
        currentKey.value = keys[0]!
      }
    },
    { immediate: true },
  )

  onScopeDispose(
    router.afterEach((_to, _from, failure) => {
      if (isNavigationFailure(failure, NavigationFailureType.aborted)) {
        cursorToPanel(options.keys.value)
      }
    }),
  )

  return { followKeyMove }
}
