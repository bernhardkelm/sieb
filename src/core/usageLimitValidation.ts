import { isPlainObject } from '#core/isPlainObject.ts'
import { USAGE_LIMITS, type ReportedLimit, type UsageLimit } from '#core/usageLimit.ts'

const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/u

/**
 * Reads the limit of a limited result. Nothing in it is refused, so a worker with another list of
 * limits never leaves the check running until it times out.
 * @param {unknown} value - Raw limit
 * @returns {ReportedLimit} - Limit, an unknown kind counts as usage, an unreadable time as none
 */
export const readReportedLimit = (value: unknown): ReportedLimit => {
  const raw = isPlainObject(value) ? value : {}
  const kind = (USAGE_LIMITS as readonly unknown[]).includes(raw.kind)
    ? (raw.kind as UsageLimit)
    : 'usage'
  const time = typeof raw.resetsAt === 'string' && ISO_TIME.test(raw.resetsAt) ? raw.resetsAt : ''
  const at = Date.parse(time)

  return { kind, resetsAt: Number.isNaN(at) ? null : new Date(at).toISOString() }
}
