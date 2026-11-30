// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { CLAIM, testConfig } from '#checker/__tests__/checkFixtures.ts'
import { runSettingsOf } from '#checker/claude/runSettings.ts'

const config = { ...testConfig('/work'), model: 'sonnet', effort: 'low' as const }

describe('runSettingsOf', () => {
  it.each([undefined, null, { model: null, effort: null, webHosts: null }])(
    'uses the environment for a claim with %j',
    (settings) => {
      expect(runSettingsOf({ ...CLAIM, settings }, config)).toEqual({
        model: { value: 'sonnet', source: 'worker' },
        effort: { value: 'low', source: 'worker' },
        webHosts: { hosts: config.webDomains, source: 'worker' },
      })
    },
  )

  it('prefers each value sieb set', () => {
    expect(
      runSettingsOf(
        { ...CLAIM, settings: { model: 'opus', effort: null, webHosts: ['osv.dev'] } },
        config,
      ),
    ).toEqual({
      model: { value: 'opus', source: 'sieb' },
      effort: { value: 'low', source: 'worker' },
      webHosts: { hosts: ['osv.dev'], source: 'sieb' },
    })
  })

  it('takes an empty list as no host, never as the fallback', () => {
    expect(
      runSettingsOf({ ...CLAIM, settings: { model: null, effort: null, webHosts: [] } }, config)
        .webHosts,
    ).toEqual({ hosts: [], source: 'sieb' })
  })
})
