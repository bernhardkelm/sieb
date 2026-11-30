// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'

import { DAY_MS } from '#core/timeUnits.ts'
import {
  checkFixture,
  insertEndedCheck,
  NGINX,
  START,
} from '#server/checks/__tests__/checkFixtures.ts'
import { startCheckRetention } from '#server/checks/checkRetention.ts'
import { readUsage } from '#server/checks/readUsage.ts'
import { queueForUser } from '#server/checks/userCommands.ts'
import { claimForWorker } from '#server/checks/workerCommands.ts'
import { deleteOldChecks } from '#server/db/deleteOldChecks.ts'
import { getProposal, listProposals } from '#server/db/proposalRepository.ts'
import { readCheckMetrics } from '#server/db/readCheckMetrics.ts'

const RETENTION_DAYS = 180

/**
 * Returns a time before START.
 * @param {number} days - Days before START
 * @param {number} ms - Further ms before that, negative for later
 * @returns {Date} - Time
 */
const daysAgo = (days: number, ms = 0): Date => new Date(START.getTime() - days * DAY_MS - ms)

/**
 * Lists the ids of the stored checks.
 * @param {ReturnType<typeof checkFixture>['db']} db - Database
 * @returns {number[]} - Ids
 */
const idsOf = (db: ReturnType<typeof checkFixture>['db']): number[] =>
  (db.prepare('SELECT id FROM checks ORDER BY id').all() as { id: number }[]).map((row) => row.id)

/**
 * Inserts a proposal filed by a check.
 * @param {ReturnType<typeof checkFixture>['db']} db - Database
 * @param {number} checkId - Check id
 * @returns {number} - Proposal id
 */
const insertCheckProposal = (db: ReturnType<typeof checkFixture>['db'], checkId: number): number =>
  Number(
    db
      .prepare(
        `INSERT INTO decision_proposals (vuln_id, scope, image_refs, target_key, verdict, summary,
           confidence, evidence, unknowns, refs, evidence_basis, image_access, proposed_by,
           proposed_via, token_id, client_label, client_kind, basis_decisions, created_at, check_id)
         VALUES ('CVE-2025-1000', 'image', ?, ?, 'needs_patch', 'Reachable.', 'high', '[]', '[]',
           '[]', '["image"]', '[]', 'alice', 'token', 7, ?, 'auto_check', '[]', 't', ?)`,
      )
      .run(JSON.stringify([NGINX]), JSON.stringify([NGINX]), `Auto-check #${checkId}`, checkId)
      .lastInsertRowid,
  )

describe('deleteOldChecks', () => {
  it('deletes done, failed and cancelled checks that ended before the cutoff and no other', () => {
    const { db } = checkFixture()
    const cutoff = daysAgo(RETENTION_DAYS)

    insertEndedCheck(db, { state: 'done', finishedAt: daysAgo(RETENTION_DAYS, 1) })
    insertEndedCheck(db, { state: 'failed', finishedAt: daysAgo(400) })
    insertEndedCheck(db, { state: 'cancelled', finishedAt: daysAgo(181) })
    const kept = [
      insertEndedCheck(db, { finishedAt: cutoff }),
      insertEndedCheck(db, { finishedAt: daysAgo(RETENTION_DAYS, -1) }),
    ]

    expect(deleteOldChecks(db, cutoff)).toBe(3)
    expect(idsOf(db)).toEqual(kept)
    expect(deleteOldChecks(db, cutoff)).toBe(0)
  })

  it('never deletes open checks, however old', () => {
    const { db, context, findings } = checkFixture()

    queueForUser(context, 'alice', [findings.nginx, findings.redis])
    claimForWorker(context)

    expect(deleteOldChecks(db, new Date(START.getTime() + 1000 * DAY_MS))).toBe(0)
    expect(idsOf(db)).toHaveLength(2)
  })

  it('deletes at most one batch, the oldest first', () => {
    const { db } = checkFixture()
    const ids = [300, 400, 200].map((days) => insertEndedCheck(db, { finishedAt: daysAgo(days) }))

    expect(deleteOldChecks(db, daysAgo(RETENTION_DAYS), 2)).toBe(2)
    expect(idsOf(db)).toEqual([ids[2]])
    expect(deleteOldChecks(db, daysAgo(RETENTION_DAYS), 2)).toBe(1)
  })

  it('keeps proposals with the number of their deleted check and links nothing else to it', () => {
    const { db, context, findings } = checkFixture()
    const check = insertEndedCheck(db, { finishedAt: daysAgo(200) })
    const proposalId = insertCheckProposal(db, check)

    expect(getProposal(db, proposalId)?.check).toEqual({
      id: check,
      stored: true,
      run: null,
      escalatedFrom: null,
      escalatedTo: null,
    })

    deleteOldChecks(db, daysAgo(RETENTION_DAYS))
    queueForUser(context, 'alice', [findings.nginx])

    expect(idsOf(db)).toEqual([check + 1])
    expect(getProposal(db, proposalId)).toMatchObject({
      clientLabel: `Auto-check #${check}`,
      check: { id: check, stored: false },
    })
    expect(listProposals(db, { state: 'open' })).toHaveLength(1)
  })

  it('leaves the counters and the usage windows as they were', () => {
    const { db, context } = checkFixture()

    insertEndedCheck(db, { finishedAt: daysAgo(200), durationMs: 4500 })
    insertEndedCheck(db, { state: 'failed', finishedAt: daysAgo(200) })
    insertEndedCheck(db, { state: 'cancelled', finishedAt: daysAgo(200), durationMs: 9 })
    insertEndedCheck(db, { finishedAt: daysAgo(30), durationMs: 1500 })
    const before = {
      metrics: readCheckMetrics(db, true, context.clock()),
      usage: readUsage(context, 'UTC'),
    }

    deleteOldChecks(db, daysAgo(RETENTION_DAYS), 2)
    deleteOldChecks(db, daysAgo(RETENTION_DAYS), 2)

    expect(idsOf(db)).toHaveLength(1)
    expect(readCheckMetrics(db, true, context.clock())).toEqual(before.metrics)
    expect(before.metrics).toMatchObject({
      finished: { done: 2, failed: 1, cancelled: 1 },
      durationSecondsSum: 66,
      durationCount: 3,
    })
    expect(readUsage(context, 'UTC')).toEqual(before.usage)
    expect(before.usage.windows.last30Days.checks).toBe(1)
  })

  it('keeps the whole usage window with the shortest retention', () => {
    const { db, context } = checkFixture()

    insertEndedCheck(db, { finishedAt: daysAgo(30) })

    expect(deleteOldChecks(db, daysAgo(30))).toBe(0)
    expect(readUsage(context, 'UTC').windows.last30Days.checks).toBe(1)
  })
})

describe('startCheckRetention', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('deletes at once and on every tick, with one log line when it deleted something', () => {
    vi.useFakeTimers()
    const { db } = checkFixture()
    const now = { ms: START.getTime() }
    const logs: string[] = []

    insertEndedCheck(db, { finishedAt: daysAgo(RETENTION_DAYS, 1) })
    insertEndedCheck(db, { finishedAt: daysAgo(RETENTION_DAYS - 1) })

    const retention = startCheckRetention({
      db,
      clock: () => new Date(now.ms),
      retentionDays: RETENTION_DAYS,
      log: (line) => logs.push(line),
      intervalMs: 1000,
    })

    expect(logs).toEqual([
      '[sieb] check cleanup deleted 1 checks that ended more than 180 days ago',
    ])

    vi.advanceTimersByTime(1000)
    expect(logs).toHaveLength(1)

    now.ms += 2 * DAY_MS
    vi.advanceTimersByTime(1000)
    expect(logs).toHaveLength(2)
    expect(idsOf(db)).toEqual([])

    retention.stop()
    insertEndedCheck(db, { finishedAt: daysAgo(400) })
    vi.advanceTimersByTime(5000)
    expect(idsOf(db)).toHaveLength(1)
  })

  it('survives a failing run', () => {
    vi.useFakeTimers()
    const { db } = checkFixture()
    const logs: string[] = []

    db.exec('ALTER TABLE checks RENAME TO checks_gone')
    const retention = startCheckRetention({
      db,
      clock: () => START,
      retentionDays: RETENTION_DAYS,
      log: (line) => logs.push(line),
      intervalMs: 1000,
    })

    expect(logs[0]).toMatch(/check cleanup failed/)
    retention.stop()
  })
})
