/** Wall-clock time in some time zone, month 1 to 12 */
export interface WallTime {
  year: number
  month: number
  day: number
  hour: number
  minute: number
}

/**
 * Reads the wall-clock time of a moment in a time zone.
 * @param {number} at - Epoch milliseconds
 * @param {string} zone - IANA time zone
 * @returns {WallTime} - Wall-clock time
 * @throws {RangeError} - For an unknown time zone
 */
export const wallTimeOf = (at: number, zone: string): WallTime => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
  }).formatToParts(at)

  /**
   * Returns one numeric part.
   * @param {Intl.DateTimeFormatPartTypes} type - Part
   * @returns {number} - Value
   */
  const part = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((candidate) => candidate.type === type)?.value)

  return {
    year: part('year'),
    month: part('month'),
    day: part('day'),
    hour: part('hour'),
    minute: part('minute'),
  }
}

/**
 * Returns the epoch milliseconds of a wall-clock time read as UTC. Days past the end of a month
 * roll over.
 * @param {WallTime} time - Wall-clock time
 * @returns {number} - Epoch milliseconds
 */
const asUtc = ({ year, month, day, hour, minute }: WallTime): number =>
  Date.UTC(year, month - 1, day, hour, minute)

/**
 * Converts a wall-clock time in a time zone to a moment.
 * @param {WallTime} time - Wall-clock time
 * @param {string} zone - IANA time zone
 * @returns {number} - Epoch milliseconds
 * @throws {RangeError} - For an unknown time zone
 */
export const zonedToEpoch = (time: WallTime, zone: string): number => {
  const target = asUtc(time)
  const first = target - (asUtc(wallTimeOf(target, zone)) - target)

  // the offset at the first guess can differ across a clock change
  return first - (asUtc(wallTimeOf(first, zone)) - target)
}
