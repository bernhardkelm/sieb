import type { TodoEntry } from '@/components/home/todoEntry'
import { countOf, formatCount } from '@/format/count'

/**
 * Sums the work up in one line.
 * @param {number} open - Findings that need work
 * @param {readonly TodoEntry[]} entries - Unfiltered to-do entries
 * @param {number} waiting - Findings that wait for upstream
 * @returns {string} - Such as "141 findings open · 3 items overdue · 25 waiting"
 */
export const homeSummary = (
  open: number,
  entries: readonly TodoEntry[],
  waiting: number,
): string => {
  const overdue = entries.filter(({ group }) => group === 'overdue').length

  return [
    `${countOf(open, 'finding')} open`,
    ...(overdue > 0 ? [`${countOf(overdue, 'item')} overdue`] : []),
    ...(waiting > 0 ? [`${formatCount(waiting)} waiting`] : []),
  ].join(' · ')
}
