import { describe, expect, it } from 'vitest'

import type { BulkProposalOutcome, BulkProposalResult } from '#core/proposalBulk.ts'
import {
  bulkFailureTitle,
  bulkProgressText,
  bulkResultText,
  inconclusiveNote,
  outdatedWarning,
} from '@/format/bulkProposalText'

/**
 * Builds results with one outcome each.
 * @param {BulkProposalOutcome[]} outcomes - Outcomes in order
 * @returns {BulkProposalResult[]} - Results with ids and CVEs from 1
 */
const results = (...outcomes: BulkProposalOutcome[]): BulkProposalResult[] =>
  outcomes.map((outcome, index) => ({ id: index + 1, vulnId: `CVE-2025-${index + 1}`, outcome }))

describe('bulkResultText', () => {
  it('counts the written proposals without a description when nothing was skipped', () => {
    expect(bulkResultText('Rejected', results('rejected', 'rejected', 'rejected'))).toEqual({
      title: 'Rejected 3',
      description: undefined,
      wrote: true,
    })
  })

  it('names a single skip reason and lists the skipped proposals', () => {
    expect(
      bulkResultText(
        'Accepted',
        results('accepted', 'accepted', 'conflict', 'accepted', 'accepted'),
      ),
    ).toEqual({
      title: 'Accepted 4, skipped 1 (changed meanwhile)',
      description: 'CVE-2025-3 changed meanwhile',
      wrote: true,
    })
  })

  it('counts mixed reasons and shortens a long list', () => {
    const text = bulkResultText('Accepted', [
      ...results('conflict', 'inconclusive', 'not_open', 'conflict', 'not_found', 'conflict'),
      { id: 99, vulnId: null, outcome: 'not_acceptable' },
    ])

    expect(text).toEqual({
      title:
        'Accepted 0, skipped 7 (3 changed meanwhile, 1 inconclusive, 1 already closed, 1 not found, 1 not acceptable)',
      description:
        'CVE-2025-1 changed meanwhile, CVE-2025-2 inconclusive, CVE-2025-3 already closed, CVE-2025-4 changed meanwhile, CVE-2025-5 not found and 2 more',
      wrote: false,
    })
  })
})

describe('bulkResultText of a stopped run', () => {
  it('adds how many proposals it left unsent, after the skips', () => {
    expect(bulkResultText('Accepted', results('accepted', 'accepted'), 190).title).toBe(
      'Accepted 2, stopped with 190 left',
    )
    expect(bulkResultText('Accepted', results('accepted', 'inconclusive'), 3).title).toBe(
      'Accepted 1, skipped 1 (inconclusive), stopped with 3 left',
    )
  })
})

describe('bulkFailureTitle', () => {
  it('counts the proposals left unhandled', () => {
    expect(bulkFailureTitle('Accepted', 210)).toBe('210 proposals not accepted')
    expect(bulkFailureTitle('Rejected', 1)).toBe('1 proposal not rejected')
  })
})

describe('bulkProgressText', () => {
  it('counts while writing, names the stop and the reload', () => {
    const writing = { phase: 'writing', done: 40, total: 230 } as const

    expect(bulkProgressText('Accepting', writing, false)).toBe('Accepting 40 of 230…')
    expect(bulkProgressText('Accepting', writing, true)).toBe('Stopping after the current request…')
    expect(bulkProgressText('Rejecting', { ...writing, phase: 'refreshing' }, true)).toBe(
      'Updating Inbox…',
    )
  })
})

describe('outdatedWarning', () => {
  it('says what accepting outdated proposals does, in singular and plural', () => {
    expect(outdatedWarning(0)).toBeNull()
    expect(outdatedWarning(1)).toBe(
      "1 is outdated: a decision on its target changed after Claude filed it. Accepting applies Claude's proposal instead of the current decision, if there is one.",
    )
    expect(outdatedWarning(23)).toBe(
      "23 are outdated: a decision on their targets changed after Claude filed them. Accepting applies Claude's proposals instead of the current decisions, if there are any.",
    )
  })
})

describe('inconclusiveNote', () => {
  it('names the skipped proposals in singular and plural', () => {
    expect(inconclusiveNote(0)).toBeNull()
    expect(inconclusiveNote(1)).toBe(
      'Skipped: 1 inconclusive. It stays selected, review it on its own.',
    )
    expect(inconclusiveNote(2)).toBe(
      'Skipped: 2 inconclusive. They stay selected, review them one by one.',
    )
  })
})
