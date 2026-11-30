import { describe, expect, it } from 'vitest'

import { checkReturnsTexts } from '@/format/checkReturnsText'

describe('checkReturnsTexts', () => {
  it('counts the returns per cause', () => {
    expect(checkReturnsTexts({ limitReturns: 0, workerReturns: 0 })).toEqual([])
    expect(checkReturnsTexts({ limitReturns: 1, workerReturns: 0 })).toEqual([
      'returned to the queue, usage limit, once',
    ])
    expect(checkReturnsTexts({ limitReturns: 3, workerReturns: 1 })).toEqual([
      'returned to the queue, usage limit, 3 times',
      'returned to the queue, worker stopped or lost, once',
    ])
    expect(checkReturnsTexts({ limitReturns: 0, workerReturns: 2 })).toEqual([
      'returned to the queue, worker stopped or lost, 2 times',
    ])
  })
})
