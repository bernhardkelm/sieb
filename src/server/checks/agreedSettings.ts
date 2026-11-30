import { reportMatchesClaim, type ReportedRunSettings } from '#core/checkRunSettings.ts'
import type { CheckContext } from '#server/checks/checkContext.ts'
import type { StoredCheck } from '#server/db/checkRows.ts'
import { sentSettingsOf } from '#server/db/checkRunSettings.ts'

/**
 * Returns the settings a worker reports when they agree with what sieb sent. A report that does not
 * is logged and dropped, the check then keeps showing the sent values as unconfirmed.
 * @param {CheckContext} context - Check context
 * @param {StoredCheck} check - Running check
 * @param {ReportedRunSettings | null} reported - Validated report
 * @returns {ReportedRunSettings | null} - Report to store, null for none
 */
export const agreedSettings = (
  context: CheckContext,
  check: StoredCheck,
  reported: ReportedRunSettings | null,
): ReportedRunSettings | null => {
  const sent = sentSettingsOf(context.db, check)

  if (reported === null || reportMatchesClaim(sent, reported)) {
    return reported
  }

  context.log(`[sieb] check ${check.id}: the worker reports other settings than sieb sent`)
  return null
}
