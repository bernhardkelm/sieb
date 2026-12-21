import { describe, expect, it } from 'vitest'

import { bulkProgressLabel, bulkProgressText } from '@/format/bulkProgressText'

const ACCEPTING = { verb: 'Accepting', noun: { singular: 'proposal' } }

describe('bulkProgressText', () => {
  it('counts while writing, names the stop and the reload', () => {
    const writing = { phase: 'writing', done: 40, total: 230 } as const

    expect(bulkProgressText(ACCEPTING, writing, false)).toBe('Accepting 40 of 230 proposals…')
    expect(bulkProgressText(ACCEPTING, { ...writing, total: 1, done: 0 }, false)).toBe(
      'Accepting 0 of 1 proposal…',
    )
    expect(bulkProgressText(ACCEPTING, writing, true)).toBe('Stopping after the current request…')
    expect(bulkProgressText(ACCEPTING, { ...writing, phase: 'refreshing' }, true)).toBe(
      'Updating the list…',
    )
  })
})

describe('bulkProgressLabel', () => {
  it('names the action with the plural noun', () => {
    expect(bulkProgressLabel(ACCEPTING)).toBe('Accepting proposals')
    expect(bulkProgressLabel({ verb: 'Deciding', noun: { singular: 'finding' } })).toBe(
      'Deciding findings',
    )
  })
})
