import { groupBy } from '#core/groupBy.ts'
import { leadAndMore } from '@/components/home/todoEntry'
import { isWaiting } from '@/components/home/todoList'
import { compareDays, compareUrgency, type WorkFinding } from '@/components/home/workFinding'

/** Findings of one image that only wait for upstream */
export interface WaitingEntry {
  imageRef: string
  waitingFor: string
  dueDay: string | null
  since: string // ISO timestamp of the oldest plan
  findings: number
}

/**
 * Builds the list of upstream waits with nothing to do yet.
 * @param {readonly WorkFinding[]} matching - Findings a filter leaves
 * @param {string} today - Today as YYYY-MM-DD
 * @returns {WaitingEntry[]} - Entries, next review first, without a review day last
 */
export const waitingEntries = (matching: readonly WorkFinding[], today: string): WaitingEntry[] =>
  [
    ...groupBy(
      matching.filter((finding) => isWaiting(finding, today)),
      ({ imageRef }) => imageRef,
    ),
  ]
    .map(([imageRef, findings]) => ({
      imageRef,
      waitingFor: leadAndMore([...findings].sort(compareUrgency).map(({ text }) => text)),
      dueDay: findings.map(({ dueDay }) => dueDay).sort(compareDays)[0] ?? null,
      since: findings.map(({ since }) => since).sort()[0]!,
      findings: findings.length,
    }))
    .sort((a, b) => compareDays(a.dueDay, b.dueDay) || a.imageRef.localeCompare(b.imageRef))

export interface UpstreamSplit {
  waiting: number // findings whose review is not due yet
  inTodo: number // findings whose review is due, listed in To do
}

/**
 * Splits the upstream findings into those that wait and those whose review is due.
 * @param {readonly WorkFinding[]} findings - Findings
 * @param {string} today - Today as YYYY-MM-DD
 * @returns {UpstreamSplit} - Findings of both
 */
export const upstreamSplit = (findings: readonly WorkFinding[], today: string): UpstreamSplit => {
  const upstream = findings.filter(({ kind }) => kind === 'upstream')
  const waiting = upstream.filter((finding) => isWaiting(finding, today)).length

  return { waiting, inTodo: upstream.length - waiting }
}
