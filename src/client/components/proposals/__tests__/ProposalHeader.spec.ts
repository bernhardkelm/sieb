import type { VueWrapper } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ProposalFix } from '#core/proposal.ts'
import type { ProposalView } from '#core/proposalView.ts'
import { buildProposal, buildProposalDetail } from '@/__tests__/proposalDetailBuilders'
import { mountOnAppRoutes } from '@/__tests__/mountOnAppRoutes'
import ProposalHeader from '@/components/proposals/ProposalHeader.vue'

const FIX: ProposalFix = {
  action: 'upgrade libxslt to 1.1.43-r4 (rebuild on the current base)',
  layer: null,
  fixedVersion: '1.1.43-r4',
  change: null,
  effort: null,
  availability: null,
  waitingFor: null,
  interim: null,
}

let wrapper: VueWrapper | null = null

/**
 * Mounts the review header on a proposal.
 * @param {Partial<ProposalView>} overrides - Proposal fields to set
 * @returns {Promise<VueWrapper>} - Wrapper
 */
const header = async (overrides: Partial<ProposalView>): Promise<VueWrapper> => {
  wrapper = (
    await mountOnAppRoutes(
      ProposalHeader,
      {
        detail: buildProposalDetail({ proposal: buildProposal(overrides) }),
      },
      '/inbox/proposals/7',
    )
  ).wrapper
  return wrapper
}

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  vi.unstubAllGlobals()
})

describe('ProposalHeader', () => {
  it('shows the verdict and confidence without the patch action, What to do holds it', async () => {
    const claim = (
      await header({
        verdict: 'needs_patch',
        justification: null,
        fix: { ...FIX, layer: 'base_image' },
      })
    ).get('.claim')

    expect(claim.get('.verdict-chip').text()).toBe('Needs patch')
    expect(claim.text()).toContain('Medium confidence')
    expect(claim.find('.patch-action').exists()).toBe(false)
  })

  it('labels an inconclusive proposal and its dismissal', async () => {
    expect(
      (await header({ verdict: 'inconclusive', justification: null, missing: ['registry access'] }))
        .get('.verdict-chip')
        .text(),
    ).toBe('Could not determine')
    wrapper?.unmount()

    const dismissed = await header({
      verdict: 'inconclusive',
      justification: null,
      missing: ['registry access'],
      state: 'rejected',
      resolution: 'rejected',
      resolutionNote: 'Checked by hand',
      resolvedAt: '2026-11-26T12:00:00.000Z',
      resolvedBy: 'alice',
    })

    expect(dismissed.get('.state .chip').text()).toBe('Dismissed')
    expect(dismissed.get('.state').text()).toContain('Dismissed by alice')
  })

  it('names the client kind in the proposer line, an Auto-check and older proposals by label', async () => {
    const proposerOf = async (overrides: Partial<ProposalView>): Promise<string> => {
      const text = (await header(overrides)).get('.proposer').text()

      wrapper?.unmount()
      return text
    }

    expect(await proposerOf({ clientKind: 'claude_app' })).toMatch(
      /^Proposed by dev via Claude app ·/,
    )
    expect(await proposerOf({ clientKind: 'auto_check', clientLabel: 'Auto-check #2' })).toMatch(
      /^Proposed by dev via Auto-check #2 ·/,
    )
    expect(await proposerOf({ clientKind: null })).toMatch(
      /^Proposed by dev via Claude Code \(laptop\) ·/,
    )
  })
})
