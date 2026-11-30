/**
 * Returns the query for a done check whose whole run lies after a time. Such a check got through
 * whatever limit came at that time, one that was already under way need not have. The bound on the
 * end adds nothing but the index checks_finished.
 * @param {string} at - SQL of the time, a column or a named parameter
 * @returns {string} - SQL
 */
export const doneSinceSql = (at: string): string =>
  `SELECT 1 FROM checks c WHERE c.state = 'done' AND c.finished_at > ${at} AND c.started_at > ${at}`
