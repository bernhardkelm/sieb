import type { Ref } from 'vue'

import { useFindingPanel } from '@/composables/useFindingPanel'

/** Side panel that shows one entry of a list */
export interface CursorPanel {
  /** Id of the shown entry, null while the panel is closed */
  shownId: Readonly<Ref<string | null>>
  /** Shows another entry, resolves with whether the navigation went through */
  open: (id: string) => Promise<boolean>
}

/**
 * Returns the side panel a list cursor drives.
 * @param {CursorPanel | undefined} panel - Panel of the view, the finding panel when omitted
 * @returns {CursorPanel} - Panel
 */
export const useCursorPanel = (panel?: CursorPanel): CursorPanel => {
  const { findingId, openFinding } = useFindingPanel()

  return panel ?? { shownId: findingId, open: openFinding }
}
