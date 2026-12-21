import type { BulkProgress } from '@/composables/useBulkProgress'
import type { BulkNoun } from '@/format/bulkCount'
import { countOf, formatCount, pluralize } from '@/format/count'

/** Wording of a running bulk action */
export interface BulkProgressWords {
  /** Present participle, such as Accepting */
  verb: string
  noun: BulkNoun
}

/**
 * Describes a running bulk action: "Accepting 40 of 230 proposals…" while requests run, the stop
 * once asked for, and the reload of the list afterwards.
 * @param {BulkProgressWords} words - Verb and noun of the action
 * @param {BulkProgress} progress - Phase and counts
 * @param {boolean} stopping - Whether the user asked to stop
 * @returns {string} - Progress text
 */
export const bulkProgressText = (
  { verb, noun }: BulkProgressWords,
  { phase, done, total }: BulkProgress,
  stopping: boolean,
): string => {
  if (phase === 'refreshing') {
    return 'Updating the list…'
  }

  return stopping
    ? 'Stopping after the current request…'
    : `${verb} ${formatCount(done)} of ${countOf(total, noun.singular, noun.plural)}…`
}

/**
 * Names the progress bar of a bulk action for assistive technology.
 * @param {BulkProgressWords} words - Verb and noun of the action
 * @returns {string} - Such as "Accepting proposals"
 */
export const bulkProgressLabel = ({ verb, noun }: BulkProgressWords): string =>
  `${verb} ${pluralize(2, noun.singular, noun.plural)}`
