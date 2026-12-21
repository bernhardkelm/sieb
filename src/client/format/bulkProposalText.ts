import type { BulkProposalOutcome, BulkProposalResult } from '#core/proposalBulk.ts'
import type { BulkProgress } from '@/composables/useBulkProgress'
import { countOf, formatCount } from '@/format/count'

type SkipOutcome = Exclude<BulkProposalOutcome, 'accepted' | 'rejected'>

const SKIP_LABELS: Record<SkipOutcome, string> = {
  conflict: 'changed meanwhile',
  inconclusive: 'inconclusive',
  not_acceptable: 'not acceptable',
  not_open: 'already closed',
  not_found: 'not found',
}

const LISTED_SKIPS = 5

export interface BulkResultText {
  title: string
  description: string | undefined
  /** Whether any proposal was written, a toast without writes is a notice */
  wrote: boolean
}

/**
 * Returns whether an outcome is a skip.
 * @param {BulkProposalOutcome} outcome - Outcome
 * @returns {boolean} - True for every outcome but accepted and rejected
 */
const isSkip = (outcome: BulkProposalOutcome): outcome is SkipOutcome =>
  outcome !== 'accepted' && outcome !== 'rejected'

/**
 * Names the reasons of the skipped proposals: the label alone for one reason, else the count
 * per reason in the order of the first skip.
 * @param {readonly SkipOutcome[]} skips - Outcomes of the skipped proposals
 * @returns {string} - Such as "inconclusive" or "2 changed meanwhile, 1 inconclusive"
 */
const reasonsText = (skips: readonly SkipOutcome[]): string => {
  const counts = new Map<SkipOutcome, number>()

  for (const skip of skips) {
    counts.set(skip, (counts.get(skip) ?? 0) + 1)
  }

  return counts.size === 1
    ? SKIP_LABELS[skips[0]!]
    : [...counts].map(([skip, count]) => `${count} ${SKIP_LABELS[skip]}`).join(', ')
}

/**
 * Lists the skipped proposals by CVE with their reason, the first five and how many more.
 * @param {readonly BulkProposalResult[]} skipped - Skipped results
 * @returns {string} - Such as "CVE-2025-1 changed meanwhile, CVE-2025-2 inconclusive and 3 more"
 */
const skippedList = (skipped: readonly BulkProposalResult[]): string => {
  const listed = skipped
    .slice(0, LISTED_SKIPS)
    .map(
      (result) =>
        `${result.vulnId ?? `#${result.id}`} ${SKIP_LABELS[result.outcome as SkipOutcome]}`,
    )
    .join(', ')
  const more = skipped.length - LISTED_SKIPS

  return more > 0 ? `${listed} and ${more} more` : listed
}

/**
 * Builds the toast of a bulk accept or reject: "Accepted 4, skipped 1 (inconclusive)" with the
 * skipped proposals listed below, or "Rejected 3" when nothing was skipped. A stopped run adds
 * how many proposals it left unsent: "Accepted 40, stopped with 190 left".
 * @param {string} verb - Past tense of the action, Accepted or Rejected
 * @param {readonly BulkProposalResult[]} results - Results of the batch
 * @param {number} left - Proposals a stopped run did not send, 0 when it ran to the end
 * @returns {BulkResultText} - Title, description and whether anything was written
 */
export const bulkResultText = (
  verb: string,
  results: readonly BulkProposalResult[],
  left = 0,
): BulkResultText => {
  const skipped = results.filter((result) => isSkip(result.outcome))
  const done = results.length - skipped.length
  const skips = skipped.map((result) => result.outcome as SkipOutcome)
  const stopped = left > 0 ? `, stopped with ${formatCount(left)} left` : ''

  return {
    title:
      skipped.length === 0
        ? `${verb} ${done}${stopped}`
        : `${verb} ${done}, skipped ${skipped.length} (${reasonsText(skips)})${stopped}`,
    description: skipped.length === 0 ? undefined : skippedList(skipped),
    wrote: done > 0,
  }
}

/**
 * Warns that a bulk accept contains outdated proposals and what accepting them does.
 * @param {number} count - Outdated proposals the accept takes
 * @returns {string | null} - Warning, null without any
 */
export const outdatedWarning = (count: number): string | null => {
  if (count === 0) {
    return null
  }

  return count === 1
    ? "1 is outdated: a decision on its target changed after Claude filed it. Accepting applies Claude's proposal instead of the current decision, if there is one."
    : `${formatCount(count)} are outdated: a decision on their targets changed after Claude filed them. Accepting applies Claude's proposals instead of the current decisions, if there are any.`
}

/**
 * Names the inconclusive proposals a bulk accept leaves out.
 * @param {number} count - Inconclusive proposals among the checked ones
 * @returns {string | null} - Note, null without any
 */
export const inconclusiveNote = (count: number): string | null => {
  if (count === 0) {
    return null
  }

  return count === 1
    ? 'Skipped: 1 inconclusive. It stays selected, review it on its own.'
    : `Skipped: ${formatCount(count)} inconclusive. They stay selected, review them one by one.`
}

/**
 * Names the proposals a failed request and the ones after it left unhandled.
 * @param {string} verb - Past tense of the action, Accepted or Rejected
 * @param {number} count - Proposals not handled
 * @returns {string} - Such as "210 proposals not accepted"
 */
export const bulkFailureTitle = (verb: string, count: number): string =>
  `${countOf(count, 'proposal')} not ${verb.toLowerCase()}`

/**
 * Describes a running bulk action: "Accepting 40 of 230…" while requests run, the stop once
 * asked for, and the reload of the Inbox afterwards.
 * @param {string} verb - Present participle of the action, Accepting or Rejecting
 * @param {BulkProgress} progress - Phase and counts
 * @param {boolean} stopping - Whether the user asked to stop
 * @returns {string} - Progress text
 */
export const bulkProgressText = (
  verb: string,
  { phase, done, total }: BulkProgress,
  stopping: boolean,
): string => {
  if (phase === 'refreshing') {
    return 'Updating Inbox…'
  }

  return stopping
    ? 'Stopping after the current request…'
    : `${verb} ${formatCount(done)} of ${formatCount(total)}…`
}
