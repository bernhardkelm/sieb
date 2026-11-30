// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { HOUR_MS } from '#core/timeUnits.ts'
import type { WorkerClaim } from '#core/workerProtocol.ts'
import {
  ahead,
  claims,
  limited,
  recordedHits,
  threeQueued,
  wait,
  type QueuedFixture,
} from '#server/checks/__tests__/parallelChecksFixture.ts'
import { resumeForUser } from '#server/checks/userCommands.ts'
import { claimForWorker } from '#server/checks/workerCommands.ts'

/**
 * Stops two runs with a limit of their own each, the second one started after the first limit, while
 * a third run goes on.
 * @param {number[]} hours - Hours until the reset of either limit
 * @returns {{ fixture: QueuedFixture; third: WorkerClaim }} - Fixture and the run that goes on
 */
const twoLimits = (hours: number[]): { fixture: QueuedFixture; third: WorkerClaim } => {
  const fixture = threeQueued(2)
  const [first, third] = claims(fixture, 2)

  for (const [n, time] of hours.entries()) {
    const run = n === 0 ? first! : claimForWorker(fixture.context)!

    wait(fixture, 1000)
    limited(fixture, run, { resetsAt: ahead(fixture, time * HOUR_MS) })
    resumeForUser(fixture.context, 'bob')
    wait(fixture, 1000)
  }

  return { fixture, third: third! }
}

describe('a limit that repeats two earlier ones', () => {
  it.each([
    ['second', [1, 4]],
    ['first', [4, 1]],
  ])('keeps the pause that ends last, the %s one', (_, hours) => {
    const { fixture, third } = twoLimits(hours)

    limited(fixture, third)
    const [first, second, echo] = recordedHits(fixture)

    expect([first?.echo, second?.echo, echo?.echo]).toEqual([0, 0, 1])
    expect(echo?.paused_until).toBe(hours[0] === 4 ? first?.paused_until : second?.paused_until)
  })
})
