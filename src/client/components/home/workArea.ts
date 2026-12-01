import { WORK_KINDS, type WorkKind } from '#core/openWork.ts'
import type { TrendPoint } from '@/components/home/workTrend'

type Point = [x: number, y: number]

export interface AreaBand {
  kind: WorkKind
  fill: string // path of the band in a 100 by 100 box
  line: string // upper edge, only where the band has height
}

export interface WorkArea {
  bands: AreaBand[] // only over the points that know the split
  totalLine: string // line of the total over the older points
  max: number
}

/**
 * Returns the x position of a point in percent of the time covered.
 * @param {readonly TrendPoint[]} points - Points, oldest first
 * @param {number} index - Index of the point
 * @returns {number} - Percent of the width
 */
export const pointX = (points: readonly TrendPoint[], index: number): number => {
  const start = Date.parse(points[0]!.at)
  const span = Date.parse(points.at(-1)!.at) - start

  return span > 0 ? ((Date.parse(points[index]!.at) - start) / span) * 100 : 100
}

/**
 * Returns the index of the point nearest to a position.
 * @param {readonly TrendPoint[]} points - Points, oldest first
 * @param {number} percent - Position in percent of the width
 * @returns {number} - Index
 */
export const nearestPoint = (points: readonly TrendPoint[], percent: number): number =>
  points.reduce(
    (best, _, index) =>
      Math.abs(pointX(points, index) - percent) < Math.abs(pointX(points, best) - percent)
        ? index
        : best,
    0,
  )

/**
 * Joins points to a path, starting anew after points that are left out.
 * @param {readonly (Point | null)[]} points - Points, null for a gap
 * @returns {string} - Path data
 */
const pathOf = (points: readonly (Point | null)[]): string =>
  points
    .map((point, index) => {
      if (point === null) {
        return ''
      }

      const command = (points[index - 1] ?? null) === null ? 'M' : 'L'

      return `${command}${point[0].toFixed(2)} ${point[1].toFixed(2)}`
    })
    .join('')

/**
 * Stacks the points to bands from a zero baseline; older points without a split only draw the
 * total.
 * @param {readonly TrendPoint[]} points - Points, oldest first
 * @returns {WorkArea} - Bands from the baseline up, total line and the largest total
 */
export const workArea = (points: readonly TrendPoint[]): WorkArea => {
  const max = Math.max(...points.map(({ total }) => total))

  /**
   * Returns the height of a count in percent.
   * @param {number} count - Findings
   * @returns {number} - Percent of the height
   */
  const height = (count: number): number => (max === 0 ? 0 : (count / max) * 100)

  const firstSplit = points.findIndex(({ split }) => split !== null)
  const known = points.flatMap(({ split }, index) =>
    split === null ? [] : [{ split, x: pointX(points, index) }],
  )
  let lower: Point[] = known.map(({ x }) => [x, 100])

  const bands = WORK_KINDS.map((kind): AreaBand => {
    const base = lower
    const upper = known.map(({ split, x }, index): Point => [
      x,
      base[index]![1] - height(split[kind]),
    ])
    const line = upper.map((point, index) => (known[index]!.split[kind] > 0 ? point : null))

    lower = upper

    return { kind, fill: `${pathOf([...upper, ...[...base].reverse()])}Z`, line: pathOf(line) }
  })
  const older = points
    .slice(0, firstSplit + 1)
    .map(({ total }, index): Point => [pointX(points, index), 100 - height(total)])

  return { bands, totalLine: older.length > 1 ? pathOf(older) : '', max }
}
