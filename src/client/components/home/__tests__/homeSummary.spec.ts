import { describe, expect, it } from 'vitest'

import { homeSummary } from '@/components/home/homeSummary'

import { homeLists, planned } from './homeBuilders'

describe('homeSummary', () => {
  it('names open findings, overdue items and waiting findings', () => {
    const { todo } = homeLists([planned({}, -1)])

    expect(homeSummary(141, todo(), 25)).toBe('141 findings open · 1 item overdue · 25 waiting')
  })

  it('leaves out what is zero', () => {
    expect(homeSummary(0, [], 0)).toBe('0 findings open')
  })
})
