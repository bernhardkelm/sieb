import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ChecksResponse } from '#core/check.ts'
import { buildCheck, buildChecksResponse } from '@/__tests__/checkBuilders'
import { mountOnAppRoutes } from '@/__tests__/mountOnAppRoutes'
import RecheckNote from '@/components/proposals/RecheckNote.vue'
import { useChecksStore } from '@/stores/checksStore'
import { useProposalReviewStore } from '@/stores/proposalReviewStore'

const ESCALATED = buildCheck({ id: 5, escalates: { checkId: 2, stored: true, proposalId: 7 } })

let wrapper: VueWrapper | null = null

/**
 * Mounts the note of proposal 7 under a checks answer.
 * @param {Partial<ChecksResponse>} answer - Answer fields
 * @returns {Promise<VueWrapper>} - Wrapper
 */
const mountNote = async (answer: Partial<ChecksResponse>): Promise<VueWrapper> => {
  wrapper = (await mountOnAppRoutes(RecheckNote, { proposalId: 7 }, '/inbox/proposals/7')).wrapper
  useChecksStore().response = buildChecksResponse(answer)
  await flushPromises()
  return wrapper
}

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
})

describe('RecheckNote', () => {
  it('names the check that re-checks the proposal while it is queued or runs', async () => {
    const note = await mountNote({ queued: [ESCALATED] })

    expect(note.text()).toBe(
      'Being re-checked with a stronger model or more effort (#5, queued). Its proposal replaces this one unless you decide before.',
    )
    expect(note.get('a').attributes('href')).toBe('/checks/5')

    useChecksStore().response = buildChecksResponse({
      running: [{ ...ESCALATED, state: 'running', position: null }],
    })
    await flushPromises()
    expect(note.text()).toContain('(#5, running)')
  })

  it('stays away from proposals no open check re-checks', async () => {
    const note = await mountNote({
      queued: [{ ...ESCALATED, escalates: { checkId: 2, stored: true, proposalId: 8 } }],
      recent: [{ ...ESCALATED, state: 'done' }],
    })

    expect(note.find('.recheck-note').exists()).toBe(false)
  })

  it('goes with the check and reloads the proposal it may have replaced', async () => {
    const note = await mountNote({ queued: [ESCALATED] })
    const reload = vi.spyOn(useProposalReviewStore(), 'reload').mockResolvedValue()

    useChecksStore().response = buildChecksResponse({ recent: [{ ...ESCALATED, state: 'done' }] })
    await flushPromises()
    expect(note.find('.recheck-note').exists()).toBe(false)
    expect(reload).toHaveBeenCalledTimes(1)
  })
})
