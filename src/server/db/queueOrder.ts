import { KEPT_PLACE_WORKER_RETURNS } from '#core/checkLimits.ts'
import { KEPT_PLACE_RETURNS } from '#core/usageLimit.ts'

/**
 * Returns the ORDER BY terms of the queue: by id, but a check comes after the ones with fewer returns
 * beyond those that leave it its place, KEPT_PLACE_RETURNS after a limit and
 * KEPT_PLACE_WORKER_RETURNS by workers. The ones beyond count together.
 * @param {string} prefix - Prefix of the columns of checks, such as "c."
 * @returns {string} - SQL
 */
export const queueOrderSql = (prefix = ''): string =>
  `MAX(0, ${prefix}limit_returns - ${KEPT_PLACE_RETURNS}) +
   MAX(0, ${prefix}worker_returns - ${KEPT_PLACE_WORKER_RETURNS}), ${prefix}id`
