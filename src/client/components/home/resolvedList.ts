import type { FindingView } from '#core/findingView.ts'
import { groupBy } from '#core/groupBy.ts'
import { DAY_MS } from '#core/timeUnits.ts'

const RECENT_DAYS = 7

/** Findings of one image that are no longer found */
export interface ResolvedEntry {
  imageRef: string
  findings: number
  resolvedAt: string // ISO timestamp of the latest one
}

/**
 * Collects the findings resolved in the last 7 days per image.
 * @param {readonly FindingView[]} findings - Findings
 * @param {Date} now - Current time
 * @returns {ResolvedEntry[]} - Entries, latest first
 */
export const resolvedEntries = (findings: readonly FindingView[], now: Date): ResolvedEntry[] => {
  const since = new Date(now.getTime() - RECENT_DAYS * DAY_MS).toISOString()
  const recent = findings.filter(({ resolvedAt }) => resolvedAt !== null && resolvedAt >= since)

  return [...groupBy(recent, ({ imageRef }) => imageRef)]
    .map(([imageRef, group]) => ({
      imageRef,
      findings: group.length,
      resolvedAt: group
        .map(({ resolvedAt }) => resolvedAt!)
        .sort()
        .at(-1)!,
    }))
    .sort(
      (a, b) => b.resolvedAt.localeCompare(a.resolvedAt) || a.imageRef.localeCompare(b.imageRef),
    )
}
