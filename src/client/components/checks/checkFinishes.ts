import type { CheckView, ChecksResponse } from '#core/check.ts'
import { openChecksOf } from '@/components/checks/checkLookup'

export interface CheckFinishTracker {
  /** Returns the checks of the user to announce, those that left running since the last answer */
  next: (response: ChecksResponse, me: string | null) => CheckView[]
}

/**
 * Returns whether an ended check is announced. A check that was escalated is not, the escalated one
 * speaks for both. Cancelled checks are not, except an escalated one whose first proposal is still
 * open and was not announced yet.
 * @param {CheckView} check - Ended check
 * @param {readonly CheckView[]} recent - Ended checks of the answer
 * @returns {boolean} - True for a check worth a toast
 */
const isAnnounced = (check: CheckView, recent: readonly CheckView[]): boolean => {
  if (check.state !== 'cancelled') {
    return check.escalatedTo === null
  }

  return recent.some(
    (first) => first.id === check.escalates?.checkId && first.proposalState === 'open',
  )
}

/**
 * Tracks which checks were open in the previous checks answer, so each check that ends is
 * reported once, also an escalated one that was queued and ended in between. The first answer only
 * records the open checks: checks that had already ended when the page loaded are never reported.
 * @returns {CheckFinishTracker} - Tracker
 */
export const createCheckFinishTracker = (): CheckFinishTracker => {
  let watched = new Set<number>()

  return {
    next: (response, me) => {
      const ended = response.recent.filter(
        (check) =>
          (watched.has(check.id) ||
            (check.escalates !== null && watched.has(check.escalates.checkId))) &&
          me !== null &&
          check.requestedBy === me &&
          isAnnounced(check, response.recent),
      )

      watched = new Set(openChecksOf(response).map((check) => check.id))
      return ended
    },
  }
}
