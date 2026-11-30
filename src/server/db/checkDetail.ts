import type { DatabaseSync } from 'node:sqlite'

import type { CheckDetail, CheckedImage } from '#core/check.ts'
import { getCheck } from '#server/db/checkRepository.ts'
import type { StoredCheck } from '#server/db/checkRows.ts'
import { readRunSettingsOf } from '#server/db/checkRunSettings.ts'
import { getCheckView } from '#server/db/checkViews.ts'

/**
 * Returns the images a check exported, for an older check its pulled digest without tag.
 * @param {StoredCheck} check - Check
 * @returns {CheckedImage[]} - Images, primary first, empty when the worker reported none
 */
const pulledImagesOf = (check: StoredCheck): CheckedImage[] =>
  check.pulledImages ??
  (check.pulledDigest === null ? [] : [{ digest: check.pulledDigest, tag: null }])

/**
 * Returns whether a check is the newest one of its finding: an open check, else the one that
 * ended last.
 * @param {DatabaseSync} db - Open database
 * @param {StoredCheck} check - Check
 * @returns {boolean} - False when another check of the finding is open or ended later
 */
const isLatest = (db: DatabaseSync, check: StoredCheck): boolean =>
  check.finishedAt === null ||
  db
    .prepare(
      `SELECT 1 FROM checks WHERE finding_id = ? AND id <> ?
         AND (finished_at IS NULL OR (finished_at, id) > (?, ?)) LIMIT 1`,
    )
    .get(check.findingId, check.id, check.finishedAt, check.id) === undefined

/**
 * Reads everything the detail view of a check shows.
 * @param {DatabaseSync} db - Open database
 * @param {number} id - Check id
 * @returns {CheckDetail | null} - Detail, null when unknown
 */
export const readCheckDetail = (db: DatabaseSync, id: number): CheckDetail | null => {
  const check = getCheck(db, id)
  const view = getCheckView(db, id)

  if (check === null || view === null) {
    return null
  }

  return {
    ...view,
    latest: isLatest(db, check),
    usage: check.usage,
    reply: check.reply,
    pulledImages: pulledImagesOf(check),
    source: check.source,
    settings: readRunSettingsOf(db, check),
  }
}
