import { describe, expect, it } from 'vitest'

import { needsEscalation, type EscalationFacts } from '#core/checkEscalation.ts'
import {
  CLAUDE_EFFORTS,
  isLowerEffort,
  namesOpus,
  namesOtherThanOpus,
  type ClaudeEffort,
} from '#core/claudeModel.ts'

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

const LOWER = `
        low medium high xhigh max
  low    -    x     x    x    x
  medium -    -     x    x    x
  high   -    -     -    x    x
  xhigh  -    -     -    -    x
  max    -    -     -    -    -`

/** Every effort against every effort of the escalation pair, read from the table above */
const EFFORT_PAIRS = LOWER.trim()
  .split('\n')
  .slice(1)
  .flatMap((line) => {
    const [effort, ...marks] = line.trim().split(/ +/)

    return CLAUDE_EFFORTS.map((than, index): [ClaudeEffort, ClaudeEffort, boolean] => [
      effort as ClaudeEffort,
      than,
      marks[index] === 'x',
    ])
  })

describe('isLowerEffort', () => {
  it.each(EFFORT_PAIRS)('%s below %s is %s', (effort, than, lower) => {
    expect(isLowerEffort(effort, than)).toBe(lower)
  })
})

describe('needsEscalation on Opus', () => {
  const opus = (effort: ClaudeEffort, fields: Partial<EscalationFacts> = {}): EscalationFacts =>
    facts({
      model: { value: 'opus', source: 'sieb' },
      effort: { value: effort, source: 'sieb' },
      ...fields,
    })

  it.each(EFFORT_PAIRS)('%s against a pair of %s is %s', (effort, pair, escalates) => {
    expect(needsEscalation({ ...SETTING, effort: pair }, opus(effort))).toBe(escalates)
  })

  it.each([
    ['opus', 'claude-opus-4-1'],
    ['claude-opus-4-1', 'opus'],
    ['opus[1m]', 'us.anthropic.claude-opus-4-v1'],
  ])('takes a run on %s and a pair on %s for the same model', (model, pair) => {
    const run = { value: model, source: 'sieb' } as const

    expect(needsEscalation({ ...SETTING, model: pair }, opus('medium', { model: run }))).toBe(true)
    expect(needsEscalation({ ...SETTING, model: pair }, opus('high', { model: run }))).toBe(false)
  })

  it.each(['sonnet', 'opusplan', 'default', 'best'])('does nothing for a pair on %s', (model) => {
    expect(needsEscalation({ ...SETTING, model }, opus('low'))).toBe(false)
  })

  it('asks for an inconclusive proposal of any confidence', () => {
    expect(
      needsEscalation(SETTING, opus('medium', { verdict: 'inconclusive', confidence: 'high' })),
    ).toBe(true)
  })

  it.each<[string, Partial<EscalationFacts>]>([
    ['a sure proposal', { confidence: 'medium' }],
    ['an effort the worker chose', { effort: { value: 'medium', source: 'worker' } }],
    ['the default effort of Claude Code', { effort: { value: null, source: 'worker' } }],
    ['a model the worker chose', { model: { value: 'opus', source: 'worker' } }],
    ['an unconfirmed report', { confirmed: false }],
  ])('leaves %s alone', (_name, fields) => {
    expect(needsEscalation(SETTING, opus('medium', fields))).toBe(false)
  })

  it('does nothing while switched off', () => {
    expect(needsEscalation({ ...SETTING, enabled: false }, opus('low'))).toBe(false)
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
    [
      'a run on Opus with the effort of the pair',
      {
        model: { value: 'claude-opus-4-1', source: 'sieb' },
        effort: { value: 'high', source: 'sieb' },
      },
    ],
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
