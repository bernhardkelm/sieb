import { describe, expect, it } from 'vitest'

import { failedCheckTasks } from '@/components/home/homeTasks'
import { GRID_ROWS } from '@/components/home/workGrid'
import { buildCheck } from '@/__tests__/checkBuilders'
import { expiringItem, kevItem, proposalItem, reopenedItem } from '@/__tests__/inboxItemBuilders'

import { endOfDay, finding, homeLists, planned, waits } from './homeBuilders'

const IMAGE = 'r/x'

/**
 * Returns the fields that tie an Inbox item to a finding.
 * @param {{ id: number; vulnId: string }} view - Finding
 * @returns {{ vulnId: string; imageRef: string }} - Item fields
 */
const on = (view: { vulnId: string }): { vulnId: string; imageRef: string } => ({
  vulnId: view.vulnId,
  imageRef: IMAGE,
})

describe('Inbox items on Home', () => {
  it('notes proposals on the row of their finding instead of listing them', () => {
    const view = finding({ imageRef: IMAGE })
    const { todo } = homeLists([view], [proposalItem(1, { ...on(view), imageRefs: [IMAGE] })])

    expect(todo().map(({ kind, note }) => [kind, note])).toEqual([
      ['undecided', '1 proposal in the Inbox'],
    ])
  })

  it('lists a re-opened decision only as its undecided row', () => {
    const view = finding({ imageRef: IMAGE }, { status: 'accepted', expiresAt: endOfDay(-1) })
    const item = reopenedItem(1, {
      ...on(view),
      refs: { decisionId: view.decision!.id, findingId: view.id },
    })

    expect(
      homeLists([view], [item])
        .todo()
        .map(({ kind }) => kind),
    ).toEqual(['undecided'])
  })

  it('moves a row with a new KEV listing to Now, listed once', () => {
    const view = planned({ imageRef: IMAGE, kev: true }, 30)
    const item = kevItem(1, { ...on(view), refs: { findingId: view.id, decisionId: null } })

    expect(
      homeLists([view], [item])
        .todo()
        .map(({ kind, group }) => [kind, group]),
    ).toEqual([['patch', 'now']])
  })

  it('lists a new KEV listing on a decided or waiting finding as a task in Now', () => {
    const accepted = finding({ imageRef: IMAGE, kev: true }, { status: 'accepted' })
    const waiting = waits({ imageRef: 'r/w', kev: true }, 20)
    const items = [accepted, waiting].map((view, index) =>
      kevItem(1, {
        key: `kev:${index}`,
        ...on(view),
        severity: 'High',
        exposure: 'public',
        refs: { findingId: view.id, decisionId: null },
      }),
    )
    const { todo } = homeLists([accepted, waiting], items)
    const cell = (row: number) => ({
      cell: { row: GRID_ROWS[row]!, exposure: 'public' as const },
      due: null,
    })

    expect(todo().map(({ kind, group }) => [kind, group])).toEqual([
      ['inbox', 'now'],
      ['inbox', 'now'],
    ])
    expect(todo(cell(1), [])).toHaveLength(2)
    expect(todo(cell(0), [])).toHaveLength(0)
  })

  it('groups the other uncovered items and keeps them out of dated columns', () => {
    const view = finding({ imageRef: IMAGE }, { status: 'accepted', expiresAt: endOfDay(5) })
    const item = expiringItem(1, {
      ...on(view),
      refs: { decisionId: view.decision!.id, findingId: view.id },
    })
    const { todo } = homeLists([view], [item])

    expect(todo()).toMatchObject([{ subject: '1 decision expires', group: 'undated' }])
    expect(todo({ cell: null, due: 'later' }, [])).toHaveLength(1)
    expect(todo({ cell: null, due: 'week0' }, [])).toHaveLength(0)
  })
})

describe('failedCheckTasks', () => {
  const now = new Date('2026-12-01T10:00:00.000Z')
  const recent = buildCheck({
    findingId: 1,
    state: 'failed',
    finishedAt: '2026-11-30T10:00:00.000Z',
  })
  const source = {
    latest: [recent],
    findings: [{ id: 1, inInbox: true }],
    proposals: new Map<number, number[]>(),
    now,
  }

  it('names recent failed checks of undecided findings', () => {
    expect(failedCheckTasks(source)).toMatchObject([{ subject: '1 failed check' }])
  })

  it('leaves out handled, proposed, old and later successful ones', () => {
    const old = { ...recent, finishedAt: '2026-11-01T10:00:00.000Z' }

    expect(failedCheckTasks({ ...source, findings: [{ id: 1, inInbox: false }] })).toEqual([])
    expect(failedCheckTasks({ ...source, proposals: new Map([[1, [5]]]) })).toEqual([])
    expect(failedCheckTasks({ ...source, latest: [old] })).toEqual([])
    expect(failedCheckTasks({ ...source, latest: [{ ...recent, state: 'done' }] })).toEqual([])
  })
})
