import { describe, expect, it } from 'vitest'

import { toastLift } from '@/toast/toastLift'

const WINDOW_HEIGHT = 800
const AREA = { left: 370, right: 730, height: 80 }

/**
 * Returns the rect of a bar.
 * @param {number} left - Left edge in px
 * @param {number} top - Top edge in px
 * @param {number} width - Width in px
 * @param {number} height - Height in px
 * @returns {DOMRect} - Rect
 */
const bar = (left: number, top: number, width: number, height: number): DOMRect =>
  DOMRect.fromRect({ x: left, y: top, width, height })

describe('toastLift', () => {
  it.each<[string, DOMRect[], number]>([
    ['stays down without bars', [], 0],
    ['rises above a bar that reaches into its span', [bar(620, 744, 480, 56)], 56],
    ['ignores a bar beside it', [bar(730, 744, 370, 56), bar(0, 0, 208, 800)], 0],
    ['ignores a bar well above the stack', [bar(620, 600, 480, 56)], 0],
    ['rises above a bar over the bottom edge', [bar(620, 700, 480, 56)], 100],
    ['ignores a hidden bar and one below the window', [bar(0, 0, 0, 0), bar(620, 800, 480, 56)], 0],
    ['clears stacked bars in any order', [bar(0, 634, 1100, 110), bar(0, 744, 1100, 56)], 166],
    [
      'clears a bar the raised stack would reach',
      [bar(0, 744, 1100, 56), bar(0, 640, 1100, 50)],
      160,
    ],
    ['rounds up to whole pixels', [bar(620, 743.5, 480, 56.5)], 57],
  ])('%s', (_name, bars, expected) => {
    expect(toastLift(AREA, bars, WINDOW_HEIGHT)).toBe(expected)
  })
})
