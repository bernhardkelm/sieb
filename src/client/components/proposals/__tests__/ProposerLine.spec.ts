import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'

import { buildChecksResponse } from '@/__tests__/checkBuilders'
import { mountOnAppRoutes } from '@/__tests__/mountOnAppRoutes'
import { buildProposal } from '@/__tests__/proposalDetailBuilders'
import ProposerLine from '@/components/proposals/ProposerLine.vue'
import { useChecksStore } from '@/stores/checksStore'

type Proposal = InstanceType<typeof ProposerLine>['$props']['proposal']

const BY_CHECK = {
  proposedBy: 'alice',
  clientKind: 'auto_check',
  clientLabel: 'Auto-check #2',
} as const

const CHECK = { id: 2, stored: true, run: null, escalatedFrom: null, escalatedTo: null }

let wrapper: VueWrapper | null = null

/**
 * Mounts the line of a proposal.
 * @param {Partial<Proposal>} overrides - Proposal fields
 * @param {boolean} enabled - Whether Auto-check is on
 * @returns {Promise<VueWrapper>} - Wrapper
 */
const mountLine = async (overrides: Partial<Proposal>, enabled = true): Promise<VueWrapper> => {
  wrapper?.unmount()
  wrapper = (
    await mountOnAppRoutes(ProposerLine, { proposal: buildProposal(overrides) }, '/triage')
  ).wrapper
  useChecksStore().response = buildChecksResponse({ enabled })
  await flushPromises()
  return wrapper
}

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
})

describe('ProposerLine', () => {
  it('names the proposer with the client kind, else the agent and the client label once', async () => {
    const proposer = { proposedBy: 'alice', agent: 'Claude Code', clientLabel: 'laptop' }

    expect((await mountLine({ ...proposer, clientKind: 'claude_code_vscode' })).text()).toBe(
      'Proposed by alice via Claude Code (VS Code)',
    )
    expect((await mountLine({ ...proposer, clientKind: null })).text()).toBe(
      'Proposed by alice via Claude Code (laptop)',
    )
    expect(
      (
        await mountLine({ ...proposer, agent: null, clientLabel: 'claude.ai', clientKind: null })
      ).text(),
    ).toBe('Proposed by alice via claude.ai')
  })

  it('links the check that filed the proposal', async () => {
    const line = await mountLine({ ...BY_CHECK, check: CHECK })

    expect(line.text()).toBe('Proposed by alice via Auto-check #2')
    expect(line.get('a').attributes('href')).toBe('/checks/2')
  })

  it('names what the check ran with and links the check it is tied to', async () => {
    const run = { tier: 'rest', model: 'sonnet', effort: 'medium' } as const
    const first = await mountLine({ ...BY_CHECK, check: { ...CHECK, run, escalatedTo: 3 } })

    expect(first.text()).toBe(
      'Proposed by alice via Auto-check #2 (sonnet, medium effort, tier Rest), escalated to #3',
    )
    expect(first.findAll('a').map((link) => link.attributes('href'))).toEqual([
      '/checks/2',
      '/checks/3',
    ])

    const second = await mountLine({
      ...BY_CHECK,
      check: { ...CHECK, run: { ...run, model: null, effort: null }, escalatedFrom: 1 },
    })

    expect(second.text()).toBe('Proposed by alice via Auto-check #2 (tier Rest), escalated from #1')
  })

  it('names no tier for an older check', async () => {
    const run = { tier: null, model: 'opus', effort: null }

    expect((await mountLine({ ...BY_CHECK, check: { ...CHECK, run } })).text()).toBe(
      'Proposed by alice via Auto-check #2 (opus)',
    )
  })

  it('keeps the number of a deleted check as plain text', async () => {
    const line = await mountLine({ ...BY_CHECK, check: { ...CHECK, stored: false } })

    expect(line.text()).toBe('Proposed by alice via Auto-check #2')
    expect(line.find('a').exists()).toBe(false)
  })

  it('links nothing while Auto-check is off', async () => {
    const line = await mountLine({ ...BY_CHECK, check: CHECK }, false)

    expect(line.text()).toBe('Proposed by alice via Auto-check #2')
    expect(line.find('a').exists()).toBe(false)
  })
})
