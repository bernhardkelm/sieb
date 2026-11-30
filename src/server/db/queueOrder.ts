import { KEPT_PLACE_RETURNS } from '#core/usageLimit.ts'

/**
 * Returns the ORDER BY terms of the queue: by id, but a check a limit returned more than
 * KEPT_PLACE_RETURNS times comes after the ones with fewer returns.
 * @param {string} prefix - Prefix of the columns of checks, such as "c."
 * @returns {string} - SQL
 */
export const queueOrderSql = (prefix = ''): string =>
  `MAX(0, ${prefix}limit_returns - ${KEPT_PLACE_RETURNS}), ${prefix}id`
