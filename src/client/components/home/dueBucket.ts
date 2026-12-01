import { DAY_MS } from '#core/timeUnits.ts'
import { daysUntil } from '@/components/home/dueDay'
import type { WorkKind } from '#core/openWork.ts'
import { countByKind, type WorkFinding } from '@/components/home/workFinding'

export const DUE_BUCKETS = [
  'overdue',
  'week0',
  'week1',
  'week2',
  'week3',
  'week4',
  'week5',
  'later',
] as const

export type DueBucket = (typeof DUE_BUCKETS)[number]

export interface DueColumn extends Record<WorkKind, number> {
  bucket: DueBucket
  label: string
}

const WEEK_DAYS = 7
const WEEKS = 6

/**
 * Returns the bucket of a due day, weeks count from today.
 * @param {string | null} day - Day as YYYY-MM-DD, null for none
 * @param {string} today - Today as YYYY-MM-DD
 * @returns {DueBucket} - Bucket, later for a missing day
 */
export const dueBucket = (day: string | null, today: string): DueBucket => {
  if (day === null) {
    return 'later'
  }

  const days = daysUntil(day, today)

  if (days < 0) {
    return 'overdue'
  }

  const week = Math.floor(days / WEEK_DAYS)

  return week < WEEKS ? DUE_BUCKETS[week + 1]! : 'later'
}

const WEEK_START = new Intl.DateTimeFormat('en', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC', // days parse as UTC midnight
})
const FIXED_LABELS: Partial<Record<DueBucket, string>> = {
  overdue: 'Overdue',
  week0: 'This week',
  later: 'Later, no date',
}

/**
 * Returns the label of a bucket.
 * @param {DueBucket} bucket - Bucket
 * @param {string} today - Today as YYYY-MM-DD
 * @returns {string} - Such as "Overdue", "This week", "Dec 8" or "Later, no date"
 */
export const bucketLabel = (bucket: DueBucket, today: string): string => {
  const fixed = FIXED_LABELS[bucket]

  if (fixed !== undefined) {
    return fixed
  }

  const days = (DUE_BUCKETS.indexOf(bucket) - 1) * WEEK_DAYS

  return WEEK_START.format(new Date(Date.parse(today) + days * DAY_MS))
}

/**
 * Counts the findings per due bucket.
 * @param {readonly WorkFinding[]} findings - Findings
 * @param {string} today - Today as YYYY-MM-DD
 * @returns {DueColumn[]} - One column per bucket, in time order
 */
export const dueColumns = (findings: readonly WorkFinding[], today: string): DueColumn[] =>
  DUE_BUCKETS.map((bucket) => ({
    bucket,
    label: bucketLabel(bucket, today),
    ...countByKind(findings.filter((finding) => dueBucket(finding.dueDay, today) === bucket)),
  }))
