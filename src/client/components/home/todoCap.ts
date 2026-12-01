import type { TodoEntry, TodoGroup } from '@/components/home/todoEntry'

const UNCUT_GROUPS: readonly TodoGroup[] = ['now', 'overdue']

/**
 * Returns the entries shown before "Show all"; the urgent groups are never cut.
 * @param {readonly TodoEntry[]} entries - Ranked entries, the urgent groups first
 * @param {number} limit - Rows to show
 * @returns {TodoEntry[]} - Leading entries
 */
export const cappedEntries = (entries: readonly TodoEntry[], limit: number): TodoEntry[] => {
  const uncut = entries.filter(({ group }) => UNCUT_GROUPS.includes(group)).length

  return entries.slice(0, Math.max(limit, uncut))
}
