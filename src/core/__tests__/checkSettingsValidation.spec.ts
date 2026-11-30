import { describe, expect, it } from 'vitest'

import { buildModelInput } from '#core/__tests__/modelInput.ts'
import { MODEL_TIERS } from '#core/checkSettings.ts'
import { validateModelSettings } from '#core/modelSettingsValidation.ts'
import { validateWebHostSettings } from '#core/webHosts/webHostSettingsValidation.ts'

const HOSTS = { version: 0, source: 'sieb', disabled: ['quay.io'], own: ['docs.vendor.org'] }

describe('validateModelSettings', () => {
  it('accepts a choice and inherited values', () => {
    const input = buildModelInput({
      version: 3,
      choices: { default: { model: 'claude-opus-4[1m]' }, rest: { effort: 'medium' } },
      escalation: { enabled: false },
    })

    expect(validateModelSettings({ ...input })).toEqual({ ok: true, value: input })
  })

  it('names every missing field', () => {
    expect(validateModelSettings({})).toEqual({
      ok: false,
      errors: [
        { field: 'version', code: 'required' },
        ...MODEL_TIERS.flatMap((tier) => [
          { field: `choices.${tier}.model`, code: 'required' },
          { field: `choices.${tier}.effort`, code: 'required' },
        ]),
        { field: 'escalation.enabled', code: 'required' },
        { field: 'escalation.model', code: 'required' },
        { field: 'escalation.effort', code: 'required' },
      ],
    })
  })

  it('names every invalid field', () => {
    const { choices } = buildModelInput()

    expect(
      validateModelSettings({
        version: 1.5,
        choices: {
          ...choices,
          rest: { model: 'Opus 4', effort: 'extreme' },
          high: { model: 'a'.repeat(65), effort: null },
          public: {},
        },
        escalation: { enabled: 1, model: '--effort max', effort: 'extreme' },
      }),
    ).toEqual({
      ok: false,
      errors: [
        { field: 'version', code: 'invalid' },
        { field: 'choices', code: 'invalid' },
        { field: 'choices.high.model', code: 'too_long' },
        { field: 'choices.rest.model', code: 'invalid' },
        { field: 'choices.rest.effort', code: 'invalid' },
        { field: 'escalation.enabled', code: 'invalid' },
        { field: 'escalation.model', code: 'invalid' },
        { field: 'escalation.effort', code: 'invalid' },
      ],
    })
  })

  it('refuses an escalation pair that inherits', () => {
    expect(
      validateModelSettings({
        ...buildModelInput(),
        escalation: { enabled: true, model: null, effort: null },
      }),
    ).toEqual({
      ok: false,
      errors: [
        { field: 'escalation.model', code: 'required' },
        { field: 'escalation.effort', code: 'required' },
      ],
    })
  })
})

describe('validateWebHostSettings', () => {
  it('accepts hosts and defaults the confirmation to false', () => {
    expect(validateWebHostSettings(HOSTS)).toEqual({
      ok: true,
      value: { ...HOSTS, confirmPrivate: false },
    })
  })

  it('names refused hosts by their index and changes nothing about them', () => {
    expect(
      validateWebHostSettings({
        ...HOSTS,
        disabled: ['quay.io', 'evil.org', 5],
        own: ['ok.vendor.org', ' spaced.vendor.org', 'https://a.org', 'A.org'],
      }),
    ).toEqual({
      ok: false,
      errors: [
        { field: 'disabled.1', code: 'unknown_host' },
        { field: 'disabled.2', code: 'unknown_host' },
        { field: 'own.1', code: 'not_ascii' },
        { field: 'own.2', code: 'scheme' },
        { field: 'own.3', code: 'not_lower_case' },
      ],
    })
  })

  it('requires every field', () => {
    expect(validateWebHostSettings({ confirmPrivate: 'yes' })).toMatchObject({
      ok: false,
      errors: [
        { field: 'version', code: 'required' },
        { field: 'disabled', code: 'required' },
        { field: 'source', code: 'required' },
        { field: 'confirmPrivate', code: 'invalid' },
        { field: 'own', code: 'required' },
      ],
    })
  })
})
