import type { RouteLocationRaw } from 'vue-router'

import type { ExposureFilter } from '#core/exposure.ts'
import { maxExposure } from '#core/exposure.ts'
import { maxSeverity, type Severity } from '#core/severity.ts'
import { dueBucket } from '@/components/home/dueBucket'
import type { HomeInbox } from '@/components/home/homeInbox'
import type { HomeTask } from '@/components/home/homeTasks'
import { compareDays, compareUrgency, type WorkFinding } from '@/components/home/workFinding'
import { countOf } from '@/format/count'
import { findingFilterQuery } from '@/router/findingFilterQuery'
import { IMAGE_QUERY, ROUTE_NAMES } from '@/router/routeNames'

export type TodoKind = 'patch' | 'review' | 'undecided' | 'inbox' | 'check'

export const TODO_GROUPS = ['now', 'overdue', 'week', 'later', 'undated'] as const

export type TodoGroup = (typeof TODO_GROUPS)[number]

export interface TodoEntry {
  key: string
  kind: TodoKind
  group: TodoGroup
  subject: string
  imageRef: string | null
  what: string
  note: string | null // open proposals on its findings
  severity: Severity | null
  kev: boolean
  exposure: ExposureFilter | null // null for a task without one
  dueDay: string | null
  findings: number // left by the filter
  totalFindings: number
  to: RouteLocationRaw
}

/** Findings of one row: one image and one kind of work */
export interface RowFindings {
  kind: 'patch' | 'review' | 'undecided'
  imageRef: string
  findings: WorkFinding[] // left by the filter, at least one
  total: number
}

/**
 * Returns the group of a due day.
 * @param {string | null} day - Day as YYYY-MM-DD, null for none
 * @param {string} today - Today as YYYY-MM-DD
 * @returns {TodoGroup} - Group
 */
const groupOf = (day: string | null, today: string): TodoGroup => {
  if (day === null) {
    return 'undated'
  }

  const bucket = dueBucket(day, today)

  if (bucket === 'overdue') {
    return 'overdue'
  }

  return bucket === 'week0' ? 'week' : 'later'
}

/**
 * Returns whether the day of a finding has passed.
 * @param {WorkFinding} finding - Finding
 * @param {string} today - Today as YYYY-MM-DD
 * @returns {boolean} - True for a past day
 */
const isOverdue = ({ dueDay }: WorkFinding, today: string): boolean =>
  dueDay !== null && dueBucket(dueDay, today) === 'overdue'

/**
 * Joins a text with the number of others.
 * @param {readonly string[]} texts - Texts, the leading one first, repeats allowed
 * @returns {string} - Such as "Upgrade x and 2 more"
 */
export const leadAndMore = (texts: readonly string[]): string => {
  const distinct = [...new Set(texts)]

  return distinct.length > 1 ? `${distinct[0]} and ${distinct.length - 1} more` : distinct[0]!
}

/**
 * Returns what to do for a row.
 * @param {RowFindings['kind']} kind - Kind
 * @param {readonly WorkFinding[]} sorted - Findings, most urgent first
 * @returns {string} - Text
 */
const whatOf = (kind: RowFindings['kind'], sorted: readonly WorkFinding[]): string => {
  if (kind === 'undecided') {
    return `Triage ${leadAndMore(sorted.map(({ vulnId }) => vulnId))}`
  }

  const text = leadAndMore(sorted.map((finding) => finding.text))

  return kind === 'review' ? `Look for ${text}` : text
}

/**
 * Builds the entry of a row.
 * @param {RowFindings} row - Image, kind and findings
 * @param {Pick<HomeInbox, 'proposals' | 'newKev'>} inbox - Open proposals and new KEV listings
 * @param {string} today - Today as YYYY-MM-DD
 * @returns {TodoEntry} - Entry
 */
export const rowEntry = (
  { kind, imageRef, findings, total }: RowFindings,
  { proposals, newKev }: Pick<HomeInbox, 'proposals' | 'newKev'>,
  today: string,
): TodoEntry => {
  const sorted = [...findings].sort(
    (a, b) => Number(isOverdue(b, today)) - Number(isOverdue(a, today)) || compareUrgency(a, b),
  )
  const kev = findings.some((finding) => finding.kev)
  const dueDay = findings.map((finding) => finding.dueDay).sort(compareDays)[0] ?? null
  const open = new Set(findings.flatMap(({ id }) => proposals.get(id) ?? []))
  const now = (kind === 'undecided' && kev) || findings.some(({ id }) => newKev.has(id))

  return {
    key: `${kind}:${imageRef}`,
    kind,
    group: now ? 'now' : groupOf(dueDay, today),
    subject: imageRef,
    imageRef,
    what: whatOf(kind, sorted),
    note: open.size === 0 ? null : `${countOf(open.size, 'proposal')} in the Inbox`,
    severity: maxSeverity(findings.map((finding) => finding.severity)),
    kev,
    exposure: maxExposure(findings.map((finding) => finding.exposure)) ?? 'unknown',
    dueDay,
    findings: findings.length,
    totalFindings: total,
    to:
      kind === 'undecided'
        ? { name: ROUTE_NAMES.TRIAGE, query: findingFilterQuery({ q: imageRef }) }
        : { name: ROUTE_NAMES.IMAGES, query: { [IMAGE_QUERY]: imageRef } },
  }
}

/**
 * Builds the entry of a task.
 * @param {HomeTask} task - Task
 * @returns {TodoEntry} - Entry
 */
export const taskEntry = (task: HomeTask): TodoEntry => ({
  ...task,
  group: task.kev ? 'now' : 'undated',
  imageRef: null,
  note: null,
  dueDay: null,
  findings: 0,
  totalFindings: 0,
})
