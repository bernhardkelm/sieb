// @vitest-environment node
import { describe, expect, it } from 'vitest'

import {
  checkFixture,
  insertEndedCheck,
  insertTokenProposal,
  START,
} from '#server/checks/__tests__/checkFixtures.ts'
import { queueForUser } from '#server/checks/userCommands.ts'
import { readCheckDetail } from '#server/db/checkDetail.ts'
import { listEndedCheckViews } from '#server/db/checkViews.ts'

describe('check views', () => {
  it('carry the verdict and the state of the linked proposal', () => {
    const { db } = checkFixture()
    const proposalId = insertTokenProposal(db, { tokenId: 3, proposedBy: 'alice' })

    insertEndedCheck(db, { proposalId })
    db.exec(`UPDATE decision_proposals SET state = 'rejected', resolution = 'rejected',
      resolution_note = 'No.',
      resolved_at = 't', resolved_by = 'bob'`)
    insertEndedCheck(db)

    expect(
      listEndedCheckViews(db).map(({ proposalVerdict, proposalState }) => ({
        proposalVerdict,
        proposalState,
      })),
    ).toEqual([
      { proposalVerdict: null, proposalState: null },
      { proposalVerdict: 'needs_patch', proposalState: 'rejected' },
    ])
  })

  it('read the run time from the times when the worker reported none', () => {
    const { db } = checkFixture()

    insertEndedCheck(db)
    insertEndedCheck(db, { durationMs: 1234 })

    expect(listEndedCheckViews(db).map((check) => check.durationMs)).toEqual([1234, 60_000])
  })
})

describe('readCheckDetail', () => {
  it('marks the newest check of a finding as latest, an open one first', () => {
    const { db, context, findings } = checkFixture()
    const older = insertEndedCheck(db, { findingId: findings.nginx, state: 'failed' })
    const newer = insertEndedCheck(db, {
      findingId: findings.nginx,
      finishedAt: new Date(START.getTime() + 1),
    })
    const other = insertEndedCheck(db, { findingId: findings.redis })

    expect([older, newer, other].map((id) => readCheckDetail(db, id)?.latest)).toEqual([
      false,
      true,
      true,
    ])

    const [queued] = queueForUser(context, 'alice', [findings.nginx]).queued

    expect(readCheckDetail(db, newer)?.latest).toBe(false)
    expect(readCheckDetail(db, queued?.id ?? 0)).toMatchObject({ latest: true, position: 1 })
  })

  it('answers null for an unknown check', () => {
    expect(readCheckDetail(checkFixture().db, 1)).toBeNull()
  })
})
