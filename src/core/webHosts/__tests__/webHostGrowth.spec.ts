import { describe, expect, it } from 'vitest'

import { isGrowth, webHostGrowth, type DecidedWebHosts } from '#core/webHosts/webHostGrowth.ts'

const SIEB: DecidedWebHosts = { source: 'sieb', disabled: ['quay.io'], own: ['a.vendor.org'] }
const WORKER: DecidedWebHosts = { ...SIEB, source: 'worker' }

/**
 * Returns whether a change of SIEB grows.
 * @param {Partial<DecidedWebHosts>} change - Fields to change
 * @returns {boolean} - Growth
 */
const grows = (change: Partial<DecidedWebHosts>): boolean =>
  isGrowth(webHostGrowth(SIEB, { ...SIEB, ...change }))

describe('webHostGrowth', () => {
  it('names own hosts and built-in hosts that become reachable', () => {
    expect(
      webHostGrowth(SIEB, { ...SIEB, disabled: [], own: ['a.vendor.org', 'b.vendor.org'] }),
    ).toEqual({ source: null, own: ['b.vendor.org'], builtIn: ['quay.io'] })
  })

  it('counts a switch in either direction, with the own hosts it puts in force', () => {
    expect(webHostGrowth(WORKER, SIEB)).toEqual({
      source: 'sieb',
      own: ['a.vendor.org'],
      builtIn: [],
    })
    expect(webHostGrowth(SIEB, WORKER)).toEqual({ source: 'worker', own: [], builtIn: [] })
  })

  it('is none for a narrower list and for a list that is not in force', () => {
    expect(grows({})).toBe(false)
    expect(grows({ own: [] })).toBe(false)
    expect(grows({ disabled: ['quay.io', 'ghcr.io'] })).toBe(false)
    expect(isGrowth(webHostGrowth(WORKER, { ...WORKER, disabled: [], own: ['b.org'] }))).toBe(false)
  })
})
