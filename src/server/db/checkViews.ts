import type { DatabaseSync } from 'node:sqlite'

import type { CheckHistoryResponse, CheckView } from '#core/check.ts'
import { CHECK_HISTORY_PAGE, MAX_RECENT_CHECKS } from '#core/checkLimits.ts'
import { formatHistoryCursor, type CheckHistoryCursor } from '#server/db/checkHistoryCursor.ts'
import { queueOrderSql } from '#server/db/queueOrder.ts'
import { SELECT_CHECK_VIEW, toCheckView, type CheckViewRow } from '#server/db/checkViewRows.ts'

/**
 * Lists the open checks, the running ones first, then the queue in claim order with positions.
 * @param {DatabaseSync} db - Open database
 * @returns {CheckView[]} - Running and queued checks
 */
export const listOpenCheckViews = (db: DatabaseSync): CheckView[] => {
  const rows = db
    .prepare(
      `${SELECT_CHECK_VIEW} WHERE c.state IN ('queued', 'running') 
         ORDER BY c.state = 'queued', ${queueOrderSql('c.')}`,
    )
    .all() as unknown as CheckViewRow[]
  let position = 0

  return rows.map((row) => {
    if (row.state !== 'queued') {
      return toCheckView(row, null)
    }

    position += 1
    return toCheckView(row, position)
  })
}

/**
 * Lists ended checks, newest end first.
 * @param {DatabaseSync} db - Open database
 * @param {number} limit - Most checks returned
 * @param {CheckHistoryCursor | null} before - Last check of the previous page, null starts at the newest
 * @returns {CheckView[]} - Ended checks
 */
export const listEndedCheckViews = (
  db: DatabaseSync,
  limit: number = MAX_RECENT_CHECKS,
  before: CheckHistoryCursor | null = null,
): CheckView[] =>
  (
    db
      .prepare(
        `${SELECT_CHECK_VIEW} WHERE c.finished_at IS NOT NULL
           ${before === null ? '' : 'AND (c.finished_at, c.id) < (?, ?)'}
         ORDER BY c.finished_at DESC, c.id DESC LIMIT ?`,
      )
      .all(
        ...(before === null ? [] : [before.finishedAt, before.id]),
        limit,
      ) as unknown as CheckViewRow[]
  ).map((row) => toCheckView(row, null))

/**
 * Reads one page of the ended checks.
 * @param {DatabaseSync} db - Open database
 * @param {CheckHistoryCursor | null} before - Last check of the previous page, null for the first page
 * @param {number} size - Checks per page
 * @returns {CheckHistoryResponse} - Checks and the cursor of the next page
 */
export const readCheckHistory = (
  db: DatabaseSync,
  before: CheckHistoryCursor | null,
  size: number = CHECK_HISTORY_PAGE,
): CheckHistoryResponse => {
  const found = listEndedCheckViews(db, size + 1, before)
  const checks = found.slice(0, size)
  const last = checks.at(-1)

  return {
    checks,
    next: found.length > size && last !== undefined ? formatHistoryCursor(last) : null,
  }
}

/**
 * Reads the view of one check, with the queue position of a queued one.
 * @param {DatabaseSync} db - Open database
 * @param {number} id - Check id
 * @returns {CheckView | null} - View, null when unknown
 */
export const getCheckView = (db: DatabaseSync, id: number): CheckView | null => {
  const row = db.prepare(`${SELECT_CHECK_VIEW} WHERE c.id = ?`).get(id) as unknown as
    | CheckViewRow
    | undefined

  if (row === undefined) {
    return null
  }

  return row.state === 'queued'
    ? (listOpenCheckViews(db).find((check) => check.id === id) ?? null)
    : toCheckView(row, null)
}
