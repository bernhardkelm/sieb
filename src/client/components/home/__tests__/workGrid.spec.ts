import { describe, expect, it } from 'vitest'

import { cellParams, readHomeFilter, sameCell } from '@/components/home/homeFilter'
import { GRID_ROWS, gridColumns, workGrid } from '@/components/home/workGrid'

import { finding, homeLists } from './homeBuilders'

describe('gridColumns', () => {
  const known = { exposure: 'public' as const }

  it('shows unknown exposure only when present', () => {
    expect(gridColumns([known], true)).toEqual(['public', 'gated', 'internal'])
    expect(gridColumns([known, { exposure: null }], true)).toEqual([
      'public',
      'gated',
      'unknown',
      'internal',
    ])
  })

  it('has one column without exposure labels', () => {
    expect(gridColumns([known], false)).toEqual([null])
  })
})

describe('workGrid', () => {
  it('colours by risk, not by count', () => {
    const { work } = homeLists([
      finding({ severity: 'Critical', exposure: 'public' }),
      ...Array.from({ length: 9 }, () => finding({ severity: 'Low', exposure: 'internal' })),
    ])
    const grid = workGrid(work, true)

    expect(grid[0]![0]).toMatchObject({ count: 1, step: 5 })
    expect(grid[3]![2]).toMatchObject({ count: 9, step: 1 })
    expect(grid[1]![1]).toMatchObject({ count: 0, step: 0 })
  })
})

describe('readHomeFilter', () => {
  it('reads what the cell params write, also for the combined row', () => {
    const cell = { row: GRID_ROWS[3]!, exposure: 'gated' as const }
    const params = cellParams(cell) as Record<string, string>

    expect(sameCell(readHomeFilter(params, true).cell, cell)).toBe(true)
  })

  it('drops the exposure without labels', () => {
    expect(readHomeFilter({ sev: 'high', exp: 'public' }, false).cell).toEqual({
      row: GRID_ROWS[1],
      exposure: null,
    })
  })

  it('ignores unknown values and a severity without exposure', () => {
    expect(readHomeFilter({ sev: 'high', due: 'someday' }, true)).toEqual({ cell: null, due: null })
  })
})
