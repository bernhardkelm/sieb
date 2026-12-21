import type { Ref } from 'vue'

import type { BulkRunOutcome } from '@/api/proposalBulkApi'
import { withoutKeys } from '@/components/inbox/checkedKeys'
import { handledKeys } from '@/components/inbox/inboxBulkResults'
import type { BulkProgressState } from '@/composables/useBulkProgress'
import type { ListSelection } from '@/composables/useListSelection'
import { bulkFailureTitle, bulkResultText } from '@/format/bulkProposalText'
import { useDataVersionStore } from '@/stores/dataVersionStore'
import { notifyError, notifyNotice, notifySuccess } from '@/toast/toastManager'

/** Reload of the Inbox after a bulk action, split so the dialog closes between the two */
export interface InboxSettle {
  /** Refetches the Inbox */
  refresh: () => Promise<void>
  /** Focuses the cursor row, which moved on once its row left */
  refocus: () => Promise<void>
}

export type InboxBulkFinish = (
  verb: string,
  outcome: BulkRunOutcome,
  open: Ref<boolean>,
) => Promise<void>

/**
 * Finishes a bulk accept or reject of the Inbox: the handled rows are unchecked while skipped
 * and unsent ones stay checked, a write bumps the data version, and the Inbox is refetched while
 * the dialog shows the reload. Then the dialog closes, one toast sums up the outcome, a failed
 * request adds an error toast, and focus returns to the cursor row.
 * @param {ListSelection<string>} selection - Cursor and checked rows of the list
 * @param {InboxSettle} settle - Refetch and refocus of the Inbox, the refetch never throws
 * @param {BulkProgressState} bulkProgress - Progress the dialog shows
 * @returns {InboxBulkFinish} - Finish function, verb in past tense
 */
export const useInboxBulkFinish = (
  selection: ListSelection<string>,
  settle: InboxSettle,
  bulkProgress: BulkProgressState,
): InboxBulkFinish => {
  const dataVersion = useDataVersionStore()

  return async (verb, { results, error, stopped }, open) => {
    const total = bulkProgress.progress.value?.total ?? results.length
    const unsent = total - results.length
    const text = bulkResultText(verb, results, stopped ? unsent : 0)

    selection.checkedIds.value = withoutKeys(selection.checkedIds.value, handledKeys(results))

    bulkProgress.refreshing()
    await settle.refresh()

    // bump after the refetch, the watcher refetch it starts would discard the awaited one
    if (text.wrote) {
      dataVersion.bump()
    }

    open.value = false
    bulkProgress.end()

    if (results.length > 0) {
      ;(text.wrote ? notifySuccess : notifyNotice)(text.title, text.description)
    }

    if (error !== null) {
      notifyError(bulkFailureTitle(verb, unsent), error)
    }

    await settle.refocus()
  }
}
