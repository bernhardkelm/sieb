import { describe, expect, it } from 'vitest'

import { dueState } from '@/components/home/dueDay'
import { plainLine } from '@/components/home/plainLine'
import { workFindings } from '@/components/home/workFinding'

import { everyState, finding, planned, TODAY, waits } from './homeBuilders'

const OPTIONS = { actions: new Map<number, string>(), showKev: true }

describe('workFindings', () => {
  it('leaves out active verdicts and resolved findings', () => {
    const images = workFindings(everyState(), OPTIONS).map(({ imageRef }) => imageRef)

    expect(images).not.toContain('r/k')
    expect(images).not.toContain('r/l')
    expect(images).not.toContain('r/gone')
    expect(images).toHaveLength(13)
  })

  it('keeps an expired plan in its series with its day, undecided findings without one', () => {
    const [plan, wait, accepted] = workFindings(
      [
        planned({}, -5),
        waits({}, -3),
        finding({}, { status: 'accepted', expiresAt: '2026-11-01T00:00:00.000Z' }),
      ],
      OPTIONS,
    )

    expect(plan).toMatchObject({ kind: 'patch', dueDay: '2026-11-26' })
    expect(wait).toMatchObject({ kind: 'upstream', dueDay: '2026-11-28', text: 'libexample 2.0' })
    expect(accepted).toMatchObject({ kind: 'undecided', dueDay: null })
  })

  it('reads the due day in the local zone and calls only a past day overdue', () => {
    const late = new Date(2026, 10, 30, 23, 59, 59).toISOString()
    const early = new Date(2026, 11, 1, 0, 0, 1).toISOString()
    const [yesterday, today] = workFindings(
      [planned({}, 0, { expiresAt: late }), planned({}, 0, { expiresAt: early })],
      OPTIONS,
    )

    expect(dueState(yesterday!.dueDay!, TODAY)).toEqual({ tone: 'overdue', text: '1d overdue' })
    expect(dueState(today!.dueDay!, TODAY)).toEqual({ tone: 'due', text: 'today' })
  })

  it('prefers the action of the proposal, else the reason of the decision', () => {
    const view = planned({}, 3)
    const actions = new Map([[view.decision!.id, 'image: bump x to 2']])

    expect(workFindings([view], { ...OPTIONS, actions })[0]?.text).toBe('image: bump x to 2')
    expect(workFindings([view], OPTIONS)[0]?.text).toBe('bump it')
  })

  it('hides KEV listings without a KEV source', () => {
    expect(workFindings([finding({ kev: true })], { ...OPTIONS, showKev: false })[0]?.kev).toBe(
      false,
    )
  })
})

describe('plainLine', () => {
  it('flattens control, zero width and direction characters and cuts long text', () => {
    expect(plainLine('a\n\tb‮c​d')).toBe('a b c d')
    expect(plainLine('x'.repeat(500))).toHaveLength(160)
    expect(plainLine('<img src=x onerror=alert(1)>')).toBe('<img src=x onerror=alert(1)>')
  })
})
