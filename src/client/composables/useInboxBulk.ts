import { computed, ref, shallowRef, type ComputedRef, type DeepReadonly, type Ref } from 'vue'

import type { InboxItem, ProposalInboxItem } from '#core/inbox/inboxItem.ts'
import { bulkAcceptProposals, bulkRejectProposals } from '@/api/proposalBulkApi'
import {
  acceptBlockedBy,
  bulkTargetsOf,
  isBulkAcceptable,
  rejectBlockedBy,
  type InboxBulkTargets,
} from '@/components/inbox/inboxBulkTargets'
import { inboxBulkCounts, type InboxBulkCounts } from '@/components/inbox/inboxBulkCounts'
import { acceptItems } from '@/components/inbox/inboxBulkResults'
import { useBulkProgress, type BulkProgress } from '@/composables/useBulkProgress'
import type { ListSelection } from '@/composables/useListSelection'
import { useInboxBulkFinish, type InboxSettle } from '@/composables/useInboxBulkFinish'
import { bulkFailureTitle } from '@/format/bulkProposalText'
import { runUnlessBlocked } from '@/toast/blockedNotice'
import { notifyUnlessValidation } from '@/toast/validationNotice'

export interface InboxBulk {
  targets: ComputedRef<InboxBulkTargets>
  /** Checked items each bulk action acts on, for the counts on the buttons */
  counts: ComputedRef<InboxBulkCounts>
  acceptBlockedBy: ComputedRef<string | null>
  rejectBlockedBy: ComputedRef<string | null>
  /** Checked proposals as the Inbox showed them when the accept confirmation opened */
  acceptProposals: Ref<readonly ProposalInboxItem[]>
  acceptOpen: Ref<boolean>
  rejectOpen: Ref<boolean>
  /** Progress of the running accept or reject, null while none runs */
  progress: DeepReadonly<Ref<BulkProgress | null>>
  /** Whether the user asked to stop after the current request */
  stopping: Readonly<Ref<boolean>>
  /** Failure of the last reject, its validation errors show in the dialog */
  rejectError: Ref<unknown>
  /** Opens the accept confirmation, or names why it cannot run */
  openAccept: () => void
  /** Opens the reject dialog, or names why it cannot run */
  openReject: () => void
  accept: () => Promise<void>
  reject: (reason: string) => Promise<void>
  /** Sends no further request of the running accept or reject */
  stop: () => void
}

/** Open state of the two dialogs, created before the list cursor so it can pause the keys */
export interface InboxBulkDialogs {
  acceptOpen: Ref<boolean>
  rejectOpen: Ref<boolean>
}

const BLOCKED_TITLE = 'Not available'

/**
 * Drives the bulk accept and reject of the checked proposals in the Inbox. Accept sends every
 * checked proposal with a decidable verdict as shown when the confirmation opened, a refetch
 * behind the dialog does not change what is confirmed; inconclusive ones stay checked without a
 * request and the server skips those whose decisions changed meanwhile. Reject sends one reason for all. Both run in small requests while the dialog shows
 * the progress and can stop after the current request. Afterwards one toast sums up the outcome,
 * the handled rows are unchecked, skipped and unsent ones stay checked, and the Inbox is
 * refetched.
 * @param {ListSelection<string>} selection - Cursor and checked rows of the list
 * @param {Readonly<Ref<ReadonlyMap<string, InboxItem>>>} byKey - Listed items by key
 * @param {InboxSettle} settle - Refetch and refocus of the Inbox
 * @param {InboxBulkDialogs} dialogs - Open state of the accept and reject dialogs
 * @returns {InboxBulk} - Targets, dialog state and the actions
 */
export const useInboxBulk = (
  selection: ListSelection<string>,
  byKey: Readonly<Ref<ReadonlyMap<string, InboxItem>>>,
  settle: InboxSettle,
  { acceptOpen, rejectOpen }: InboxBulkDialogs,
): InboxBulk => {
  const bulkProgress = useBulkProgress()
  const finish = useInboxBulkFinish(selection, settle, bulkProgress)
  const targets = computed(() => bulkTargetsOf(selection.checkedInOrder.value, byKey.value))
  const acceptBlocked = computed(() => acceptBlockedBy(targets.value))
  const rejectBlocked = computed(() => rejectBlockedBy(targets.value))
  const acceptProposals = shallowRef<readonly ProposalInboxItem[]>([])
  const rejectError = ref<unknown>(null)

  /**
   * Accepts the confirmed proposals unchanged with the decisions the Inbox showed for them.
   * @returns {Promise<void>} - Resolves once settled
   */
  const accept = async (): Promise<void> => {
    const items = acceptItems(acceptProposals.value.filter(isBulkAcceptable))

    bulkProgress.start(items.length)
    await finish('Accepted', await bulkAcceptProposals(items, bulkProgress.runOptions), acceptOpen)
  }

  /**
   * Rejects the checked proposals with one reason. A first request that fails keeps the dialog
   * open with its error, nothing was rejected then.
   * @param {string} reason - Why the proposals are wrong
   * @returns {Promise<void>} - Resolves once settled
   */
  const reject = async (reason: string): Promise<void> => {
    const ids = targets.value.proposals.map((item) => item.refs.proposalId)

    rejectError.value = null
    bulkProgress.start(ids.length)

    const outcome = await bulkRejectProposals(ids, reason.trim(), bulkProgress.runOptions)

    if (outcome.results.length === 0 && outcome.error !== null) {
      rejectError.value = outcome.error
      bulkProgress.end()
      notifyUnlessValidation(bulkFailureTitle('Rejected', ids.length), outcome.error)

      return
    }

    await finish('Rejected', outcome, rejectOpen)
  }

  /**
   * Opens the accept confirmation, or names why it cannot run.
   * @returns {void}
   */
  const openAccept = (): void => {
    runUnlessBlocked(acceptBlocked.value, BLOCKED_TITLE, () => {
      acceptProposals.value = targets.value.proposals
      acceptOpen.value = true
    })
  }

  /**
   * Opens the reject dialog, or names why it cannot run.
   * @returns {void}
   */
  const openReject = (): void => {
    runUnlessBlocked(rejectBlocked.value, BLOCKED_TITLE, () => {
      rejectError.value = null
      rejectOpen.value = true
    })
  }

  return {
    targets,
    counts: computed(() => inboxBulkCounts(targets.value)),
    acceptBlockedBy: acceptBlocked,
    rejectBlockedBy: rejectBlocked,
    acceptProposals,
    acceptOpen,
    rejectOpen,
    progress: bulkProgress.progress,
    stopping: bulkProgress.stopping,
    rejectError,
    openAccept,
    openReject,
    accept,
    reject,
    stop: bulkProgress.stop,
  }
}
