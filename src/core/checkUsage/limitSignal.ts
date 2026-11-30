import { HOUR_MS } from '#core/timeUnits.ts'
import type { UsageLimit } from '#core/usageLimit.ts'

/** Length of the session window of a Claude plan */
export const SESSION_WINDOW_MS = 5 * HOUR_MS

/** A recorded Claude limit with its pause */
export interface LimitHitView {
  limit: UsageLimit
  hitAt: string
  resetsAt: string | null // reset time Claude named, null without one
  pausedUntil: string
  resumedAt: string | null // set when a user ended the pause early
  resumedBy: string | null
}

/** Measured checks per session window */
export interface LimitCapacity {
  checksPerWindow: number // median
  windows: number // measured windows it rests on
}

/** The newest session reset sieb knows */
export interface SessionReset {
  at: string // can be ahead while the limit still stands
  checksSince: number // checks that got through since
}

export interface LimitSignal {
  last: LimitHitView | null // hit whose pause is in force, else the newest of the last 30 days
  counts: { limit: UsageLimit; hits: number }[] // last 7 days, limits that were hit
  capacity: LimitCapacity | null // null while no session window was measured
  reset: SessionReset | null // null when the newest session hit named no reset time
}
