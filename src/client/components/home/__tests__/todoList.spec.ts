import { describe, expect, it } from 'vitest'

import { filterWork } from '@/components/home/homeFilter'
import { cappedEntries } from '@/components/home/todoCap'
import type { TodoEntry } from '@/components/home/todoEntry'
import { GRID_ROWS } from '@/components/home/workGrid'
import { shortImageName } from '@/format/imageName'
import { ROUTE_NAMES } from '@/router/routeNames'

import { everyState, finding, homeLists, planned, TODAY, waits } from './homeBuilders'

/**
 * Returns the group and short subject of an entry.
 * @param {TodoEntry} entry - Entry
 * @returns {string} - Such as "overdue a"
 */
const ranked = ({ group, kind, subject }: TodoEntry): string =>
  `${group} ${kind} ${shortImageName(subject)}`

describe('todoEntries', () => {
  it('ranks by group, then KEV, exposure, severity and due day', () => {
    const kev = finding({ imageRef: 'r/kev', kev: true })

    expect(
      homeLists([...everyState(), kev])
        .todo()
        .map(ranked),
    ).toEqual([
      'now undecided kev',
      'overdue patch a',
      'overdue review g',
      'week patch b',
      'later patch e',
      'later patch f',
      'later patch c',
      'undated undecided i',
      'undated patch d',
      'undated undecided reopened',
      'undated undecided j',
    ])
  })

  it('joins the findings of an image and leads with the most urgent action', () => {
    const { todo } = homeLists([
      planned({ imageRef: 'r/x', severity: 'Low' }, 1, { reason: 'bump low' }),
      planned({ imageRef: 'r/x', severity: 'Critical' }, 20, { reason: 'bump critical' }),
      planned({ imageRef: 'r/x', severity: 'High' }, 30, { reason: 'bump high' }),
    ])

    expect(todo()).toHaveLength(1)
    expect(todo()[0]).toMatchObject({
      what: 'bump critical and 2 more',
      severity: 'Critical',
      group: 'week',
      findings: 3,
    })
  })

  it('leads an overdue row with an overdue action', () => {
    const { todo } = homeLists([
      planned({ imageRef: 'r/x', severity: 'Critical' }, 5, { reason: 'bump critical' }),
      planned({ imageRef: 'r/x', severity: 'Low' }, -2, { reason: 'bump late' }),
    ])

    expect(todo()[0]).toMatchObject({ group: 'overdue', what: 'bump late and 1 more' })
  })

  it('lists an upstream review only once it is due, per finding', () => {
    const { todo } = homeLists([waits({ imageRef: 'r/w' }, 0), waits({ imageRef: 'r/w' }, 5)])

    expect(todo().map(({ kind, findings }) => [kind, findings])).toEqual([['review', 1]])
  })

  it('shows count, severity and KEV mark of the matching findings only', () => {
    const { work, todo } = homeLists([
      planned({ imageRef: 'r/x', severity: 'Critical', exposure: 'public', kev: true }, 1),
      planned({ imageRef: 'r/x', severity: 'High', exposure: 'public' }, 1),
    ])
    const filter = { cell: { row: GRID_ROWS[1]!, exposure: 'public' as const }, due: null }

    expect(todo(filter, filterWork(work, filter, TODAY))[0]).toMatchObject({
      findings: 1,
      totalFindings: 2,
      severity: 'High',
      kev: false,
    })
  })

  it('links rows to views that show them', () => {
    const { todo } = homeLists([planned({ imageRef: 'r/p' }, 1), finding({ imageRef: 'r/u' })])
    const links = Object.fromEntries(todo().map(({ kind, to }) => [kind, to]))

    expect(links.patch).toEqual({ name: ROUTE_NAMES.IMAGES, query: { image: 'r/p' } })
    expect(links.undecided).toEqual({ name: ROUTE_NAMES.TRIAGE, query: { q: 'r/u' } })
  })
})

describe('cappedEntries', () => {
  it('shows every Now and Overdue entry when they exceed the limit', () => {
    const overdue = Array.from({ length: 10 }, (_, index) =>
      planned({ imageRef: `r/${index}` }, -1),
    )
    const entries = homeLists([...overdue, planned({ imageRef: 'r/later' }, 20)]).todo()

    expect(cappedEntries(entries, 8)).toHaveLength(10)
  })

  it('counts the limit on filtered entries', () => {
    const later = Array.from({ length: 12 }, (_, index) =>
      planned({ imageRef: `r/${index}`, severity: index < 9 ? 'Low' : 'High' }, 20),
    )
    const { work, todo } = homeLists(later)
    const filter = { cell: { row: GRID_ROWS[1]!, exposure: null }, due: null }

    expect(cappedEntries(todo(filter, filterWork(work, filter, TODAY)), 8)).toHaveLength(3)
    expect(cappedEntries(todo(), 8)).toHaveLength(8)
  })
})
