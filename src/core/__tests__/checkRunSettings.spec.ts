import { describe, expect, it } from 'vitest'

import { reportMatchesClaim, type ReportedRunSettings } from '#core/checkRunSettings.ts'
import { isClaimSettings, readRunSettings } from '#core/checkRunSettingsValidation.ts'
import type { ValidationIssue } from '#core/errorApiTypes.ts'
import { MAX_WEB_HOSTS } from '#core/webHosts/webHostSyntax.ts'

const REPORT: ReportedRunSettings = {
  model: { value: 'opus', source: 'sieb' },
  effort: { value: null, source: 'worker' },
  webHosts: { hosts: ['nvd.nist.gov'], source: 'sieb' },
}

/**
 * Reads a report and returns the fields it is refused for.
 * @param {unknown} raw - Report
 * @returns {(string | null)[]} - Fields
 */
const refusedFields = (raw: unknown): (string | null)[] => {
  const errors: ValidationIssue[] = []

  expect(readRunSettings(raw, errors)).toBeUndefined()
  return errors.map(({ field }) => field)
}

const OPEN = { model: null, effort: null, webHosts: null }

describe('isClaimSettings', () => {
  it('accepts absent settings, open values and an empty host list', () => {
    expect(isClaimSettings(undefined)).toBe(true)
    expect(isClaimSettings(null)).toBe(true)
    expect(isClaimSettings({ model: null, effort: null, webHosts: null })).toBe(true)
    expect(isClaimSettings({ model: 'opus', effort: 'max', webHosts: [] })).toBe(true)
  })

  it.each([
    ['a string', 'opus'],
    ['a list', []],
    ['an empty text', ''],
    ['zero', 0],
    ['false', false],
    ['no keys', {}],
    ['a missing model', { effort: null, webHosts: null }],
    ['a missing effort', { model: null, webHosts: null }],
    ['missing hosts', { model: null, effort: null }],
    ['a misspelled key', { model: null, effort: null, webhosts: ['a.org'] }],
    ['an unknown key', { ...OPEN, tools: 'Bash' }],
    ['a prototype key', JSON.parse('{"__proto__":{"model":null},"effort":null,"webHosts":null}')],
    ['an undefined value', { ...OPEN, webHosts: undefined }],
    ['false for the hosts', { ...OPEN, webHosts: false }],
    ['an option as model', { ...OPEN, model: '--dangerously-skip-permissions' }],
    ['a model with spaces', { ...OPEN, model: 'opus --effort max' }],
    ['an empty model', { ...OPEN, model: '' }],
    ['an unknown effort', { ...OPEN, effort: 'extreme' }],
    ['hosts as text', { ...OPEN, webHosts: 'nvd.nist.gov' }],
    ['a refused host among good ones', { ...OPEN, webHosts: ['nvd.nist.gov', 'localhost'] }],
    ['a rule that breaks out of the list', { ...OPEN, webHosts: ['a.org),Bash(*'] }],
    ['a non-string host', { ...OPEN, webHosts: [1] }],
    ['a repeated host', { ...OPEN, webHosts: ['a.org', 'a.org'] }],
    [
      'too many hosts',
      {
        ...OPEN,
        webHosts: Array.from({ length: MAX_WEB_HOSTS + 1 }, (_, index) => `h${index}.vendor.org`),
      },
    ],
  ])('refuses %s', (_, settings) => {
    expect(isClaimSettings(settings)).toBe(false)
  })
})

describe('readRunSettings', () => {
  it('keeps a report, drops unknown keys and reads an absent value as null', () => {
    const errors: ValidationIssue[] = []

    expect(readRunSettings({ ...REPORT, effort: { source: 'worker' }, extra: 1 }, errors)).toEqual(
      REPORT,
    )
    expect(readRunSettings(null, errors)).toBeNull()
    expect(readRunSettings(undefined, errors)).toBeUndefined()
    expect(errors).toEqual([])
  })

  it('accepts hosts only the operator of the worker may list', () => {
    const webHosts = { hosts: ['mirror.corp'], source: 'worker' }

    expect(readRunSettings({ ...REPORT, webHosts }, [])?.webHosts).toEqual(webHosts)
  })

  it('refuses unknown shapes, sources and values', () => {
    expect(refusedFields('x')).toEqual(['settings.model', 'settings.effort', 'settings.webHosts'])
    expect(refusedFields({ ...REPORT, model: { value: 'opus', source: 'me' } })).toEqual([
      'settings.model',
    ])
    expect(refusedFields({ ...REPORT, model: { value: null, source: 'sieb' } })).toEqual([
      'settings.model',
    ])
    expect(refusedFields({ ...REPORT, model: { value: '<b>', source: 'worker' } })).toEqual([
      'settings.model',
    ])
    expect(refusedFields({ ...REPORT, effort: { value: 'x', source: 'worker' } })).toEqual([
      'settings.effort',
    ])
    expect(
      refusedFields({ ...REPORT, webHosts: { hosts: ['https://a.org'], source: 'worker' } }),
    ).toEqual(['settings.webHosts'])
  })
})

describe('reportMatchesClaim', () => {
  const sent = { model: 'opus', effort: null, webHosts: ['nvd.nist.gov'] }

  it('accepts a report that used what was sent', () => {
    expect(reportMatchesClaim(sent, REPORT)).toBe(true)
  })

  it('accepts only values of the worker when nothing was sent', () => {
    const worker: ReportedRunSettings = {
      model: { value: 'haiku', source: 'worker' },
      effort: { value: null, source: 'worker' },
      webHosts: { hosts: ['nvd.nist.gov'], source: 'worker' },
    }

    expect(reportMatchesClaim(null, worker)).toBe(true)
    expect(reportMatchesClaim(null, { ...worker, model: { value: 'haiku', source: 'sieb' } })).toBe(
      false,
    )
    expect(reportMatchesClaim(null, { ...worker, effort: { value: 'low', source: 'sieb' } })).toBe(
      false,
    )
    expect(reportMatchesClaim(null, { ...worker, webHosts: REPORT.webHosts })).toBe(false)
  })

  it('refuses other values, other hosts and a wrong attribution', () => {
    const webHosts = { hosts: ['nvd.nist.gov', 'evil.org'], source: 'sieb' as const }

    expect(reportMatchesClaim(sent, { ...REPORT, model: { value: 'haiku', source: 'sieb' } })).toBe(
      false,
    )
    expect(
      reportMatchesClaim(sent, { ...REPORT, model: { value: 'opus', source: 'worker' } }),
    ).toBe(false)
    expect(reportMatchesClaim(sent, { ...REPORT, effort: { value: 'low', source: 'sieb' } })).toBe(
      false,
    )
    expect(reportMatchesClaim(sent, { ...REPORT, webHosts })).toBe(false)
    expect(reportMatchesClaim({ ...sent, webHosts: null }, REPORT)).toBe(false)
  })
})
