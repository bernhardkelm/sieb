import { describe, expect, it } from 'vitest'

import { resolvedEntries } from '@/components/home/resolvedList'

import { finding } from './homeBuilders'

describe('resolvedEntries', () => {
  it('groups the findings of the last 7 days per image, latest first', () => {
    const now = new Date('2026-12-01T10:00:00.000Z')

    expect(
      resolvedEntries(
        [
          finding({ imageRef: 'r/a', resolvedAt: '2026-11-28T10:00:00.000Z' }),
          finding({ imageRef: 'r/a', resolvedAt: '2026-11-29T10:00:00.000Z' }),
          finding({ imageRef: 'r/b', resolvedAt: '2026-11-30T10:00:00.000Z' }),
          finding({ imageRef: 'r/old', resolvedAt: '2026-11-20T10:00:00.000Z' }),
          finding({ imageRef: 'r/open' }),
        ],
        now,
      ),
    ).toEqual([
      { imageRef: 'r/b', findings: 1, resolvedAt: '2026-11-30T10:00:00.000Z' },
      { imageRef: 'r/a', findings: 2, resolvedAt: '2026-11-29T10:00:00.000Z' },
    ])
  })
})
