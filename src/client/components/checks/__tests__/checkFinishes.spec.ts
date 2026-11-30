import { describe, expect, it } from 'vitest'

import { buildCheck, buildChecksResponse } from '@/__tests__/checkBuilders'
import { createCheckFinishTracker } from '@/components/checks/checkFinishes'

const RUNNING = buildCheck({ id: 1, state: 'running', position: null })
const QUEUED = buildCheck({ id: 2, findingId: 2, position: 1 })
const OTHERS = buildCheck({ id: 3, findingId: 3, requestedBy: 'bob', position: 2 })

/**
 * Returns a check as ended.
 * @param {ReturnType<typeof buildCheck>} check - Open check
 * @param {'done' | 'failed' | 'cancelled'} state - End state
 * @returns {ReturnType<typeof buildCheck>} - Ended check
 */
const ended = (check: ReturnType<typeof buildCheck>, state: 'done' | 'failed' | 'cancelled') => ({
  ...check,
  state,
  position: null,
  finishedAt: '2026-06-01T12:05:00.000Z',
})

describe('createCheckFinishTracker', () => {
  it('reports nothing for checks that had ended before the first answer', () => {
    const tracker = createCheckFinishTracker()

    expect(
      tracker.next(buildChecksResponse({ recent: [ended(RUNNING, 'done')] }), 'alice'),
    ).toEqual([])
  })

  it("reports the user's checks that left open for done or failed, once each", () => {
    const tracker = createCheckFinishTracker()

    tracker.next(buildChecksResponse({ running: [RUNNING], queued: [QUEUED, OTHERS] }), 'alice')

    const next = buildChecksResponse({
      recent: [ended(OTHERS, 'done'), ended(QUEUED, 'cancelled'), ended(RUNNING, 'failed')],
    })

    expect(tracker.next(next, 'alice').map((check) => [check.id, check.state])).toEqual([
      [1, 'failed'],
    ])
    expect(tracker.next(next, 'alice')).toEqual([])
  })

  it('reports every one of several that ran at once, and each on its own', () => {
    const tracker = createCheckFinishTracker()
    const second = { ...QUEUED, state: 'running' as const, position: null }

    tracker.next(buildChecksResponse({ concurrency: 2, running: [RUNNING, second] }), 'alice')

    const first = buildChecksResponse({ running: [second], recent: [ended(RUNNING, 'done')] })
    const both = buildChecksResponse({ recent: [ended(second, 'failed'), ended(RUNNING, 'done')] })

    expect(tracker.next(first, 'alice').map((check) => check.id)).toEqual([1])
    expect(tracker.next(both, 'alice').map((check) => check.id)).toEqual([2])
  })

  it('stays silent on a running check that returned to the queue until it ends', () => {
    const tracker = createCheckFinishTracker()
    const returned = buildCheck({ ...RUNNING, state: 'queued', position: 1, workerReturns: 1 })

    tracker.next(buildChecksResponse({ running: [RUNNING] }), 'alice')

    expect(tracker.next(buildChecksResponse({ queued: [returned] }), 'alice')).toEqual([])
    expect(tracker.next(buildChecksResponse({ running: [RUNNING] }), 'alice')).toEqual([])
    expect(
      tracker
        .next(buildChecksResponse({ recent: [ended(RUNNING, 'done')] }), 'alice')
        .map((check) => check.id),
    ).toEqual([1])
  })

  it('reports nothing without a known user', () => {
    const tracker = createCheckFinishTracker()

    tracker.next(buildChecksResponse({ running: [RUNNING] }), null)

    expect(tracker.next(buildChecksResponse({ recent: [ended(RUNNING, 'done')] }), null)).toEqual(
      [],
    )
  })

  describe('of an escalated check', () => {
    const FIRST = { ...ended(RUNNING, 'done'), escalatedTo: 5, proposalId: 12 }
    const SECOND = buildCheck({
      id: 5,
      escalates: { checkId: 1, stored: true, proposalId: 12 },
    })

    /**
     * Returns the ids announced over a sequence of answers.
     * @param {Parameters<typeof buildChecksResponse>[0][]} answers - Answers
     * @returns {number[][]} - Ids per answer
     */
    const announced = (...answers: Parameters<typeof buildChecksResponse>[0][]): number[][] => {
      const tracker = createCheckFinishTracker()

      return answers.map((answer) =>
        tracker.next(buildChecksResponse(answer), 'alice').map((check) => check.id),
      )
    }

    it('stays silent on the first run and announces the second', () => {
      expect(
        announced(
          { running: [RUNNING] },
          { queued: [SECOND], recent: [FIRST] },
          { recent: [ended(SECOND, 'done'), FIRST] },
          { recent: [ended(SECOND, 'done'), FIRST] },
        ),
      ).toEqual([[], [], [5], []])
    })

    it('announces the second even when both ended between two answers', () => {
      expect(
        announced({ running: [RUNNING] }, { recent: [ended(SECOND, 'failed'), FIRST] }),
      ).toEqual([[], [5]])
    })

    it('announces a cancelled one while the first proposal is open, and only then', () => {
      for (const [proposalState, ids] of [
        ['open', [5]],
        ['accepted', []],
      ] as const) {
        expect(
          announced(
            { queued: [SECOND], recent: [FIRST] },
            { recent: [ended(SECOND, 'cancelled'), { ...FIRST, proposalState }] },
          ),
        ).toEqual([[], ids])
      }
    })
  })
})
