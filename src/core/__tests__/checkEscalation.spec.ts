import { describe, expect, it } from 'vitest'

import { needsEscalation, type EscalationFacts } from '#core/checkEscalation.ts'
import { namesOpus, namesOtherThanOpus } from '#core/claudeModel.ts'

const SETTING = { enabled: true, model: 'opus', effort: 'high' } as const

/**
 * Builds a confirmed run on sonnet with a low-confidence verdict.
 * @param {Partial<EscalationFacts>} fields - Fields to set
 * @returns {EscalationFacts} - Facts
 */
const facts = (fields: Partial<EscalationFacts> = {}): EscalationFacts => ({
  confirmed: true,
  model: { value: 'sonnet', source: 'sieb' },
  effort: { value: 'medium', source: 'sieb' },
  verdict: 'not_affected',
  confidence: 'low',
  ...fields,
})

describe('namesOpus', () => {
  it.each([
    'opus',
    'opus[1m]',
    'claude-opus-4-1',
    'us.anthropic.claude-opus-4-v1',
    'claude-3-opus',
  ])('recognises %s', (model) => {
    expect(namesOpus(model)).toBe(true)
    expect(namesOtherThanOpus(model)).toBe(false)
  })

  it.each(['sonnet', 'haiku', 'claude-sonnet-4-5', 'opusplan', 'fable', 'magnumopus'])(
    'does not take %s for it',
    (model) => {
      expect(namesOpus(model)).toBe(false)
      expect(namesOtherThanOpus(model)).toBe(true)
    },
  )

  it.each(['default', 'best'])('treats %s as unknown', (model) => {
    expect(namesOtherThanOpus(model)).toBe(false)
  })
})

describe('needsEscalation', () => {
  it('asks for an unsure proposal of another model than Opus', () => {
    expect(needsEscalation(SETTING, facts())).toBe(true)
    expect(needsEscalation(SETTING, facts({ verdict: 'inconclusive', confidence: 'high' }))).toBe(
      true,
    )
  })

  it.each<[string, Partial<EscalationFacts>]>([
    ['a sure proposal', { confidence: 'medium' }],
    ['a run on Opus', { model: { value: 'claude-opus-4-1', source: 'sieb' } }],
    ['the account default', { model: { value: null, source: 'worker' } }],
    ['a model the worker chose', { model: { value: 'sonnet', source: 'worker' } }],
    ['an unconfirmed report', { confirmed: false }],
  ])('leaves %s alone', (_name, fields) => {
    expect(needsEscalation(SETTING, facts(fields))).toBe(false)
  })

  it('does nothing while switched off and for the very pair it would run with', () => {
    expect(needsEscalation({ ...SETTING, enabled: false }, facts())).toBe(false)
    expect(
      needsEscalation(
        { ...SETTING, model: 'sonnet' },
        facts({ effort: { value: 'high', source: 'sieb' } }),
      ),
    ).toBe(false)
    expect(needsEscalation({ ...SETTING, model: 'sonnet' }, facts())).toBe(true)
  })
})
