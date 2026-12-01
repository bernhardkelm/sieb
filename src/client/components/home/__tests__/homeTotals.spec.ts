import { describe, expect, it } from 'vitest'

import { DUE_BUCKETS, dueColumns } from '@/components/home/dueBucket'
import { filterWork, type HomeFilter } from '@/components/home/homeFilter'
import { upstreamSplit, waitingEntries } from '@/components/home/waitingList'
import { countByKind, kindTotal } from '@/components/home/workFinding'
import { workGrid } from '@/components/home/workGrid'
import { trendPoints } from '@/components/home/workTrend'

import { everyState, finding, homeLists, NO_FILTER, planned, TODAY, waits } from './homeBuilders'

const MIXES = {
  everyState,
  empty: () => [],
  undecidedOnly: () => [finding(), finding({ kev: true, exposure: null })],
  plannedOnly: () => [planned({}, -1), planned({}, null), waits({}, 3)],
}

describe.each(Object.entries(MIXES))('home totals of %s', (_, build) => {
  const { work, todo } = homeLists(build())
  const counts = countByKind(work)

  /**
   * Sums the findings both lists show under a filter.
   * @param {HomeFilter} filter - Filter
   * @returns {number} - Findings
   */
  const listed = (filter: HomeFilter): number => {
    const matching = filterWork(work, filter, TODAY)

    return [...todo(filter, matching), ...waitingEntries(matching, TODAY)].reduce(
      (sum, { findings }) => sum + findings,
      0,
    )
  }

  it('counts every finding once in the cards', () => {
    expect(kindTotal(counts)).toBe(work.length)
    expect(new Set(work.map(({ id }) => id)).size).toBe(work.length)
    expect(trendPoints([], counts, new Date()).at(-1)?.total).toBe(work.length)
  })

  it.each([true, false])('counts every finding once in the grid, exposure %s', (showExposure) => {
    const cells = workGrid(work, showExposure).flat()

    expect(cells.reduce((sum, { count }) => sum + count, 0)).toBe(work.length)

    for (const cell of cells) {
      expect(listed({ cell, due: null })).toBe(cell.count)
    }
  })

  it('counts every finding once in the columns and lists', () => {
    const columns = dueColumns(work, TODAY)

    expect(columns.reduce((sum, column) => sum + kindTotal(column), 0)).toBe(work.length)
    expect(listed(NO_FILTER)).toBe(work.length)

    for (const column of columns) {
      expect(listed({ cell: null, due: column.bucket })).toBe(kindTotal(column))
    }
  })

  it('splits the upstream findings between the waiting list and To do', () => {
    const { waiting, inTodo } = upstreamSplit(work, TODAY)

    expect(waiting + inTodo).toBe(counts.upstream)
  })
})

describe('dueColumns', () => {
  it('sorts days into overdue, weeks and later', () => {
    const { work } = homeLists([planned({}, -1), planned({}, 6), planned({}, 7), planned({}, 42)])

    expect(
      dueColumns(work, TODAY)
        .filter((column) => kindTotal(column) > 0)
        .map(({ bucket }) => bucket),
    ).toEqual(['overdue', 'week0', 'week1', 'later'])
    expect(dueColumns(work, TODAY).map(({ label }) => label)).toEqual([
      'Overdue',
      'This week',
      'Dec 8',
      'Dec 15',
      'Dec 22',
      'Dec 29',
      'Jan 5',
      'Later, no date',
    ])
    expect(DUE_BUCKETS).toHaveLength(8)
  })
})
