import type { DatabaseSync } from 'node:sqlite'

import {
  eligibilityFactsOf,
  findingCheckBlocker,
  type CheckBlocker,
} from '#core/checkEligibility.ts'
import { NO_PULL_REF_ERROR } from '#core/checkPrompt.ts'
import { checkPullRef, type CheckPull } from '#core/checkPull.ts'
import type { Finding } from '#core/finding.ts'
import type { ImageAccessSources } from '#core/imageVisibility.ts'
import type { FindingInstance } from '#core/instance.ts'
import type { StoredCheck } from '#server/db/checkRows.ts'
import { cancelledOutcome, failedOutcome, type CheckOutcome } from '#server/db/endCheck.ts'
import { escalationStop } from '#server/db/escalationStop.ts'
import { getFinding } from '#server/db/findingRepository.ts'
import { listInstances } from '#server/db/instanceRepository.ts'

/** What a queued check would run on */
export interface ClaimTarget {
  finding: Finding
  instances: FindingInstance[]
  pull: CheckPull
}

const BLOCKER_ERRORS: Record<CheckBlocker, string> = {
  not_found: 'The finding no longer exists.',
  resolved: 'The finding was resolved before the check started.',
  not_public: 'The image is no longer public or covered by a registry credential.',
  visibility_unknown:
    'sieb could not tell whether the image can be pulled anonymously, and no registry credential covers it.',
}

/**
 * Reads the target of a queued check, or how the check ends instead: failed when its finding is
 * gone, resolved or neither public nor covered by a usable registry credential, or when its image
 * has neither a digest nor a tag. An escalated check is cancelled in these cases, and also once its
 * re-check is no longer wanted, see escalationStop.
 * @param {DatabaseSync} db - Open database
 * @param {StoredCheck} check - Queued check
 * @param {ImageAccessSources} sources - Probe results, public registries and usable credentials
 * @returns {ClaimTarget | CheckOutcome} - Target, or the outcome
 */
export const readClaimTarget = (
  db: DatabaseSync,
  check: StoredCheck,
  sources: ImageAccessSources,
): ClaimTarget | CheckOutcome => {
  const finding = getFinding(db, check.findingId)
  const blocker = findingCheckBlocker(eligibilityFactsOf(finding, sources))
  const instances = finding === null ? [] : listInstances(db, finding.id)
  const pull = finding === null ? null : checkPullRef(finding.imageRef, instances)
  const refuse = check.escalates === null ? failedOutcome : cancelledOutcome

  if (finding === null || blocker !== null || pull === null) {
    return refuse(blocker === null ? NO_PULL_REF_ERROR : BLOCKER_ERRORS[blocker])
  }

  const stop = escalationStop(db, check)

  return stop === null ? { finding, instances, pull } : cancelledOutcome(stop)
}
