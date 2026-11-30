import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { buildFindingView } from '#core/__tests__/coreBuilders.ts'
import type { ChecksResponse } from '#core/check.ts'
import type { CheckCreateResponse } from '#core/checkQueueing.ts'
import { buildCheck, buildChecksResponse } from '@/__tests__/checkBuilders'
import { visibleText } from '@/__tests__/visibleText'
import { createChecks } from '@/api/checksApi'
import TriageSelectionBar from '@/components/triage/TriageSelectionBar.vue'
import {
  ALL_OPEN_REASON,
  COVERED_SKIP_REASON,
  OPEN_SKIP_REASON,
  WORKER_OFFLINE_REASON,
} from '@/format/checkBlockReason'
import { useChecksStore } from '@/stores/checksStore'
import { useSelectionStore } from '@/stores/selectionStore'
import { useMcpStore } from '@/stores/mcpStore'
import {
  notifyNotice,
  notifySuccess,
  notifyWithAction,
  type ToastActionChoice,
} from '@/toast/toastManager'

vi.mock('@/api/checksApi', () => ({
  fetchChecks: vi.fn<() => Promise<ChecksResponse>>(),
  createChecks: vi.fn<(ids: number[], force?: boolean) => Promise<CheckCreateResponse>>(),
  cancelCheck: vi.fn<(id: number) => Promise<void>>(),
}))
vi.mock('@/toast/toastManager', () => ({
  notifyError: vi.fn<(title: string, error: unknown) => void>(),
  notifySuccess: vi.fn<(title: string, description?: string) => void>(),
  notifyNotice: vi.fn<(title: string, description?: string) => void>(),
  notifyWithAction:
    vi.fn<(id: string, title: string, description: string, action: unknown) => void>(),
}))

let wrapper: VueWrapper | null = null

/**
 * Mounts the bar with checked findings in the selection store and the Claude integration on.
 * @param {number[]} ids - Checked finding ids
 * @param {number[]} covered - Ids an open proposal, #12, covers
 * @returns {VueWrapper} - Bar wrapper
 */
const mountBar = (ids: number[], covered: number[] = []): VueWrapper => {
  const pinia = createPinia()

  setActivePinia(pinia)
  useMcpStore().info = { enabled: true, mcpUrl: null, oauth: false, claude: null }
  useSelectionStore().register(() =>
    ids.map((id) => buildFindingView({ id, coveredByProposal: covered.includes(id) ? 12 : null })),
  )
  wrapper = mount(TriageSelectionBar, {
    props: { count: ids.length },
    global: { plugins: [pinia] },
    attachTo: document.body,
  })
  return wrapper
}

/**
 * Returns the Auto-check button of the bar.
 * @returns {HTMLButtonElement} - Button
 */
const autoCheck = (): HTMLButtonElement => wrapper!.get<HTMLButtonElement>('.auto-check').element

beforeEach(() => {
  vi.mocked(createChecks).mockReset()
  vi.mocked(notifySuccess).mockClear()
  vi.mocked(notifyNotice).mockClear()
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
})

describe('TriageSelectionBar Auto-check', () => {
  it('queues the checked rows without an open check and names the skipped ones', async () => {
    vi.mocked(createChecks).mockResolvedValue({
      queued: [buildCheck({ id: 7, findingId: 1 })],
      skipped: [{ findingId: 3, reason: 'not_public' }],
    })
    mountBar([1, 2, 3])
    useChecksStore().response = buildChecksResponse({ queued: [buildCheck({ findingId: 2 })] })
    await flushPromises()

    autoCheck().click()
    await flushPromises()

    expect(createChecks).toHaveBeenCalledWith([1, 3])
    expect(notifySuccess).toHaveBeenCalledWith(
      'Auto-check queued at #1',
      'Skipped 1: 1 without access to the image.',
    )
  })

  it('counts the rows it queues and names the skipped ones in the tooltip', async () => {
    mountBar([1, 2, 3])
    useChecksStore().response = buildChecksResponse()
    await flushPromises()

    expect(visibleText(autoCheck())).toBe('Auto-check 3')
    expect(autoCheck().getAttribute('aria-label')).toBe('Auto-check 3 findings')
    expect(autoCheck().title).toBe('Queue an Auto-check per selected finding')

    useChecksStore().response = buildChecksResponse({ queued: [buildCheck({ findingId: 2 })] })
    await flushPromises()

    expect(visibleText(autoCheck())).toBe('Auto-check 2')
    expect(autoCheck().getAttribute('aria-label')).toBe('Auto-check 2 findings')
    expect(autoCheck().title).toBe(`2 of 3 selected. ${OPEN_SKIP_REASON}`)

    useChecksStore().response = buildChecksResponse({
      queued: [buildCheck({ findingId: 2 })],
      workerOnline: false,
    })
    await flushPromises()
    expect(autoCheck().title).toBe(WORKER_OFFLINE_REASON)
  })

  it('counts rows an open proposal covers as skipped and re-sends them with force', async () => {
    vi.mocked(createChecks).mockResolvedValueOnce({
      queued: [buildCheck({ id: 7, findingId: 1 })],
      skipped: [{ findingId: 2, reason: 'covered_by_proposal', proposalId: 12 }],
    })
    vi.mocked(createChecks).mockResolvedValueOnce({ queued: [buildCheck()], skipped: [] })
    mountBar([1, 2], [2])
    useChecksStore().response = buildChecksResponse()
    await flushPromises()

    expect(visibleText(autoCheck())).toBe('Auto-check 1')
    expect(autoCheck().title).toBe(`1 of 2 selected. ${COVERED_SKIP_REASON}`)

    autoCheck().click()
    await flushPromises()
    expect(createChecks).toHaveBeenCalledWith([1, 2])

    const [, title, description, action] = vi.mocked(notifyWithAction).mock.calls.at(-1)!

    expect([title, description]).toEqual([
      'Auto-check queued at #1',
      'Skipped 1: 1 already covered by proposal #12.',
    ])
    const choice = action as ToastActionChoice

    expect(choice.label).toBe('Check anyway')
    choice.onClick()
    await flushPromises()
    expect(createChecks).toHaveBeenLastCalledWith([2], true)
  })

  it('is blocked with a reason while the worker is offline or every row has an open check', async () => {
    mountBar([2])
    useChecksStore().response = buildChecksResponse({ queued: [buildCheck({ findingId: 2 })] })
    await flushPromises()

    expect(autoCheck().getAttribute('aria-disabled')).toBe('true')
    expect(autoCheck().title).toBe(ALL_OPEN_REASON)
    expect(visibleText(autoCheck())).toBe('Auto-check')

    useChecksStore().response = buildChecksResponse({ workerOnline: false })
    await flushPromises()
    expect(autoCheck().title).toBe(WORKER_OFFLINE_REASON)
    expect(autoCheck().hasAttribute('tabindex')).toBe(false)
    expect(
      document.getElementById(autoCheck().getAttribute('aria-describedby')!)?.textContent,
    ).toBe(WORKER_OFFLINE_REASON)

    autoCheck().click()
    await flushPromises()
    expect(createChecks).not.toHaveBeenCalled()
    expect(notifyNotice).toHaveBeenCalledWith('No Auto-check queued', WORKER_OFFLINE_REASON)
  })

  it('stays blocked on a tap while the queue has no room for every row', async () => {
    const queued = Array.from({ length: 499 }, (_, index) =>
      buildCheck({ id: 100 + index, findingId: 100 + index, position: index + 1 }),
    )
    const reason =
      'The queue holds at most 500 checks: 499 are open, so at most 1 more fit. Select fewer findings.'

    mountBar([1, 2])
    useChecksStore().response = buildChecksResponse({ queued })
    await flushPromises()

    expect(visibleText(autoCheck())).toBe('Auto-check 2')
    expect(autoCheck().getAttribute('aria-disabled')).toBe('true')
    expect(autoCheck().title).toBe(reason)

    autoCheck().click()
    await flushPromises()
    expect(createChecks).not.toHaveBeenCalled()
    expect(notifyNotice).toHaveBeenCalledWith('No Auto-check queued', reason)
  })

  it('renders no Auto-check while the feature is off', async () => {
    mountBar([1])
    await flushPromises()
    expect(wrapper!.find('.auto-check').exists()).toBe(false)

    useChecksStore().response = buildChecksResponse({ enabled: false })
    await flushPromises()
    expect(wrapper!.find('.auto-check').exists()).toBe(false)

    useChecksStore().response = buildChecksResponse()
    await flushPromises()
    expect(wrapper!.find('.auto-check').exists()).toBe(true)
  })
})
