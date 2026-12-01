import type { ExposureFilter } from '#core/exposure.ts'
import { groupBy } from '#core/groupBy.ts'
import { daysUntil } from '@/components/home/dueDay'
import type { HomeFilter } from '@/components/home/homeFilter'
import type { HomeInbox } from '@/components/home/homeInbox'
import type { HomeTask } from '@/components/home/homeTasks'
import {
  rowEntry,
  taskEntry,
  TODO_GROUPS,
  type RowFindings,
  type TodoEntry,
} from '@/components/home/todoEntry'
import { compareUrgency, type Urgency, type WorkFinding } from '@/components/home/workFinding'

/**
 * Returns whether a finding only waits, its upstream review not being due yet.
 * @param {Pick<WorkFinding, 'kind' | 'dueDay'>} finding - Finding
 * @param {string} today - Today as YYYY-MM-DD
 * @returns {boolean} - True while there is nothing to do about it
 */
export const isWaiting = (finding: Pick<WorkFinding, 'kind' | 'dueDay'>, today: string): boolean =>
  finding.kind === 'upstream' && (finding.dueDay === null || daysUntil(finding.dueDay, today) > 0)

/**
 * Returns the known exposure of an entry.
 * @param {ExposureFilter | null} exposure - Exposure, unknown or none
 * @returns {Urgency['exposure']} - Exposure, null when unknown
 */
const knownExposure = (exposure: ExposureFilter | null): Urgency['exposure'] =>
  exposure === 'unknown' ? null : exposure

/**
 * Returns what ranks an entry.
 * @param {TodoEntry} entry - Entry
 * @returns {Urgency} - Urgency
 */
const urgencyOf = ({ kev, exposure, severity, dueDay }: TodoEntry): Urgency => ({
  kev,
  exposure: knownExposure(exposure),
  severity: severity ?? 'Unknown',
  dueDay,
})

/**
 * Ranks two entries: group, KEV, exposure, severity, due day. Tasks without severity follow the
 * rows of findings, a KEV listing excepted.
 * @param {TodoEntry} a - First entry
 * @param {TodoEntry} b - Second entry
 * @returns {number} - Negative when a sorts before b
 */
export const compareTodo = (a: TodoEntry, b: TodoEntry): number =>
  TODO_GROUPS.indexOf(a.group) - TODO_GROUPS.indexOf(b.group) ||
  Number(b.kev) - Number(a.kev) ||
  Number(a.severity === null) - Number(b.severity === null) ||
  compareUrgency(urgencyOf(a), urgencyOf(b)) ||
  a.subject.localeCompare(b.subject) ||
  a.key.localeCompare(b.key)

/**
 * Returns whether a filter leaves a task. Tasks have no date and belong to the undated column;
 * under a cell only a KEV listing of that severity and exposure stays.
 * @param {HomeTask} task - Task
 * @param {HomeFilter} filter - Filter
 * @returns {boolean} - True when the list shows the task
 */
export const keepsTask = (task: HomeTask, { cell, due }: HomeFilter): boolean => {
  if (due !== null && due !== 'later') {
    return false
  }

  return (
    cell === null ||
    (task.severity !== null &&
      cell.row.severities.includes(task.severity) &&
      (cell.exposure === null || cell.exposure === task.exposure))
  )
}

/**
 * Returns the identity of the row a finding belongs to.
 * @param {WorkFinding} finding - Finding
 * @returns {string} - Key of image and kind
 */
const rowKey = ({ kind, imageRef }: WorkFinding): string => `${kind} ${imageRef}`

export interface TodoSource {
  work: readonly WorkFinding[] // every finding that needs work
  matching: readonly WorkFinding[] // those the filter leaves
  tasks: readonly HomeTask[]
  inbox: Pick<HomeInbox, 'proposals' | 'newKev'>
  filter: HomeFilter
  today: string
}

/**
 * Builds the ranked to-do list: one row per image and kind of work, and the tasks.
 * @param {TodoSource} source - Findings, tasks, Inbox facts, filter and today
 * @returns {TodoEntry[]} - Entries, most urgent first
 */
export const todoEntries = ({
  work,
  matching,
  tasks,
  inbox,
  filter,
  today,
}: TodoSource): TodoEntry[] => {
  const totals = groupBy(
    work.filter((finding) => !isWaiting(finding, today)),
    rowKey,
  )
  const rows = groupBy(
    matching.filter((finding) => !isWaiting(finding, today)),
    rowKey,
  )
  const entries = [...rows].map(([key, findings]) => {
    const { kind, imageRef } = findings[0]!
    const row: RowFindings = {
      kind: kind === 'upstream' ? 'review' : kind,
      imageRef,
      findings,
      total: totals.get(key)?.length ?? findings.length,
    }

    return rowEntry(row, inbox, today)
  })

  return [...entries, ...tasks.filter((task) => keepsTask(task, filter)).map(taskEntry)].sort(
    compareTodo,
  )
}
