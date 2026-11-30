import { describe, expect, it } from 'vitest'

import { runningCountText } from '@/format/runningCountText'

describe('runningCountText', () => {
  it.each([
    [0, 1, null],
    [1, 1, null],
    [0, 2, '0 of 2'],
    [2, 3, '2 of 3'],
    [3, 2, '3'],
    [2, 1, '2'],
  ])('%d running with %d at once', (running, concurrency, text) => {
    expect(runningCountText(running, concurrency)).toBe(text)
  })
})
