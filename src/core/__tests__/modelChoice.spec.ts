import { describe, expect, it } from 'vitest'

import { buildModelChoices } from '#core/__tests__/modelInput.ts'
import { CHECK_TIERS } from '#core/checkTier.ts'
import { resolveModelChoice } from '#core/modelChoice.ts'

describe('resolveModelChoice', () => {
  it('leaves every tier to the worker while nothing is set', () => {
    for (const tier of CHECK_TIERS) {
      expect(resolveModelChoice(buildModelChoices(), tier)).toEqual({ model: null, effort: null })
    }
  })

  it('inherits model and effort from default field by field', () => {
    const choices = buildModelChoices({
      default: { model: 'sonnet', effort: 'medium' },
      kev: { model: 'opus' },
      critical: { effort: 'xhigh' },
      high: { model: 'haiku', effort: 'low' },
    })

    expect(CHECK_TIERS.map((tier) => resolveModelChoice(choices, tier))).toEqual([
      { model: 'opus', effort: 'medium' },
      { model: 'sonnet', effort: 'xhigh' },
      { model: 'haiku', effort: 'low' },
      { model: 'sonnet', effort: 'medium' },
    ])
  })

  it('keeps a tier apart from default when default leaves the rest open', () => {
    const choices = buildModelChoices({ rest: { model: 'sonnet' } })

    expect(resolveModelChoice(choices, 'rest')).toEqual({ model: 'sonnet', effort: null })
    expect(resolveModelChoice(choices, 'high')).toEqual({ model: null, effort: null })
  })
})
