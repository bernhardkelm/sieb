import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import type { CheckRunSettings as RunSettings } from '#core/checkRunSettings.ts'
import { DEFAULT_WEB_HOSTS } from '#core/webHosts/defaultWebHosts.ts'
import CheckRunSettings from '@/components/checks/CheckRunSettings.vue'
import { webHostsSummary } from '@/format/checkRunSettingsText'

const SETTINGS: RunSettings = {
  confirmed: true,
  model: { value: 'opus', source: 'sieb' },
  effort: { value: null, source: 'worker' },
  webHosts: {
    source: 'sieb',
    hosts: ['nvd.nist.gov', 'docs.vendor.org', '*.vendor.net'],
    added: ['docs.vendor.org', '*.vendor.net'],
    disabled: ['quay.io'],
  },
}

/**
 * Renders the section and returns its text with single spaces.
 * @param {Partial<RunSettings>} overrides - Fields to set
 * @returns {string} - Text
 */
const textOf = (overrides: Partial<RunSettings> = {}): string =>
  mount(CheckRunSettings, { props: { settings: { ...SETTINGS, ...overrides } } })
    .text()
    .replace(/\s+/gu, ' ')

describe('CheckRunSettings', () => {
  it('shows the requested values with who decided them', () => {
    const text = textOf()

    expect(text).toContain('opus sieb settings')
    expect(text).toContain("Claude Code's default worker environment")
    expect(text).toContain('built-in + 2, 1 disabled')
    expect(text).not.toContain('not confirmed')
  })

  it('expands to the added, disabled and built-in hosts', () => {
    const details = mount(CheckRunSettings, { props: { settings: SETTINGS } }).get('details')

    expect(details.attributes('open')).toBeUndefined()
    expect(details.findAll('ul').map((list) => list.text())).toEqual([
      'docs.vendor.org*.vendor.net',
      'quay.io',
      'nvd.nist.gov',
    ])
  })

  it('says what only the worker knows and what it did not confirm', () => {
    const text = textOf({
      confirmed: false,
      effort: { value: null, source: 'worker' },
      webHosts: null,
    })

    expect(text).toContain('Effortnot reported worker environment')
    expect(text).toContain('Web hosts not reported')
    expect(text).toContain('the worker has not confirmed it')
  })
})

describe('webHostsSummary', () => {
  const hosts = [...DEFAULT_WEB_HOSTS]

  it.each([
    [{ source: 'sieb', hosts, added: [], disabled: [] }, 'built-in'],
    [{ source: 'sieb', hosts: ['a.org'], added: ['a.org'], disabled: [] }, 'built-in + 1'],
    [{ source: 'sieb', hosts: ['a.org'], added: [], disabled: ['b.org'] }, 'built-in, 1 disabled'],
    [{ source: 'sieb', hosts: [], added: [], disabled: hosts }, 'none'],
    [{ source: 'worker', hosts: ['a.org', 'b.org'], added: ['a.org'], disabled: [] }, '2 hosts'],
  ] as const)('describes %o', (list, text) => {
    expect(
      webHostsSummary({
        source: list.source,
        hosts: [...list.hosts],
        added: [...list.added],
        disabled: [...list.disabled],
      }),
    ).toBe(text)
  })
})
