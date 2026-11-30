// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { ESCALATION_KEY, type UsageGroup } from '#core/checkUsage/overview.ts'
import type { CheckUsage } from '#core/checkUsage.ts'
import { HOUR_MS } from '#core/timeUnits.ts'
import {
  finish,
  propose,
  runUnsure,
  sonnetFixture,
} from '#server/checks/__tests__/escalationFixture.ts'
import { REDIS, type CheckFixture } from '#server/checks/__tests__/checkFixtures.ts'
import { readUsage } from '#server/checks/readUsage.ts'
import { cancelForUser, queueForUser } from '#server/checks/userCommands.ts'
import { claimForWorker } from '#server/checks/workerCommands.ts'

const USAGE: CheckUsage = {
  inputTokens: 100,
  outputTokens: 20,
  cacheReadTokens: 0,
  cacheCreationTokens: 0,
  costUsd: 0.5,
  turns: 6,
}

/**
 * Reads the tier split of the last 7 days.
 * @param {CheckFixture} fixture - Fixture
 * @returns {UsageGroup[]} - Groups
 */
const tiersOf = ({ context }: CheckFixture): UsageGroup[] =>
  readUsage(context, 'UTC').splits.last7Days.tier

describe('readUsage by tier', () => {
  it('counts both runs of an escalated check, the second one as escalation', () => {
    const fixture = sonnetFixture()

    queueForUser(fixture.context, 'alice', [fixture.findings.redis])
    const sure = claimForWorker(fixture.context)!

    propose(fixture, sure.checkId, { imageRefs: [REDIS], confidence: 'high' })
    finish(fixture, sure, { usage: USAGE })
    runUnsure(fixture, {}, { usage: USAGE })

    const claim = claimForWorker(fixture.context)!

    propose(fixture, claim.checkId, { confidence: 'high' })
    finish(fixture, claim, { usage: USAGE })

    expect(tiersOf(fixture)).toMatchObject([
      {
        key: 'high',
        checks: 2,
        escalated: 1,
        inputTokens: 200,
        outcomes: { proposal: 1, unsure: 1 },
      },
      {
        key: ESCALATION_KEY,
        checks: 1,
        escalated: 0,
        inputTokens: 100,
        outcomes: { proposal: 1, unsure: 0 },
      },
    ])
    expect(readUsage(fixture.context, 'UTC').windows.last7Days).toMatchObject({
      checks: 3,
      inputTokens: 300,
    })
  })

  it('counts stopped runs under their tier, and those of an escalation apart', () => {
    const fixture = sonnetFixture()
    const limited = { status: 'limited', limit: { kind: 'session', resetsAt: null } } as const

    queueForUser(fixture.context, 'alice', [fixture.findings.redis])
    finish(fixture, claimForWorker(fixture.context)!, { ...limited, usage: USAGE })
    cancelForUser(fixture.context, 'alice', 1)
    fixture.advance(HOUR_MS)
    runUnsure(fixture)
    finish(fixture, claimForWorker(fixture.context)!, { ...limited, usage: USAGE })

    expect(
      tiersOf(fixture).map(({ key, checks, stoppedRuns }) => [key, checks, stoppedRuns]),
    ).toEqual([
      ['high', 1, 1],
      [ESCALATION_KEY, 0, 1],
      [null, 1, 0],
    ])
  })
})
