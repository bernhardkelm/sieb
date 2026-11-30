import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { CheckDetail, ChecksResponse } from '#core/check.ts'
import type { CheckCreateResponse } from '#core/checkQueueing.ts'
import { buildCheck, buildCheckDetail, buildChecksResponse } from '@/__tests__/checkBuilders'
import { mountChecks, type ChecksMount } from '@/__tests__/mountChecks'
import { stubWindowLayout, type WindowLayout } from '@/__tests__/windowLayout'
import { ApiError } from '@/api/ApiError'
import { cancelCheck, createChecks, fetchCheckDetail, fetchChecks } from '@/api/checksApi'
import { useChecksStore } from '@/stores/checksStore'
import { useDataVersionStore } from '@/stores/dataVersionStore'

vi.mock('@/api/checksApi', () => ({
  fetchChecks: vi.fn<() => Promise<ChecksResponse>>(),
  fetchCheckHistory: vi.fn<() => Promise<unknown>>(async () => ({ checks: [], next: null })),
  fetchCheckDetail: vi.fn<typeof fetchCheckDetail>(),
  createChecks: vi.fn<(ids: number[]) => Promise<CheckCreateResponse>>(),
  cancelCheck: vi.fn<(id: number) => Promise<void>>(),
}))
vi.mock('@/toast/toastManager', () => ({
  notifyError: vi.fn<(title: string, error: unknown) => void>(),
  notifySuccess: vi.fn<(title: string, description?: string) => void>(),
  notifyNotice: vi.fn<(title: string, description?: string) => void>(),
}))

const DIGEST = `sha256:${'ab'.repeat(32)}`
const COMMIT = '3f2a9c1d8e7b6a5f4e3d2c1b0a9f8e7d6c5b4a39'
const REPLY = '<img src=x onerror="alert(1)"> Not affected, see <b>proposal</b>.'

const DONE = buildCheckDetail({
  id: 2,
  findingId: 7,
  proposalId: 12,
  proposalVerdict: 'not_affected',
  proposalState: 'rejected',
  durationMs: 187_000,
  usage: {
    inputTokens: 12_345,
    outputTokens: 1_104,
    cacheReadTokens: 30_000,
    cacheCreationTokens: 10_000,
    costUsd: 0.42,
    turns: 8,
    models: ['claude-opus-5-5', '<i>haiku</i>'],
  },
  reply: REPLY,
  pulledImages: [
    { digest: DIGEST, tag: '18-alpine' },
    { digest: `sha256:${'cd'.repeat(32)}`, tag: null },
  ],
  source: {
    repoUrl: 'https://gitlab.example.com/acme/shop.git',
    revision: COMMIT,
    fromLabel: true,
    refKind: 'label',
    ref: null,
  },
})

let layout: WindowLayout
let mounted: ChecksMount | null = null

/**
 * Opens the panel of a check.
 * @param {CheckDetail} detail - Detail the server answers
 * @param {Partial<ChecksResponse>} answer - Checks answer fields
 * @returns {Promise<VueWrapper>} - Wrapper of the page
 */
const openPanel = async (
  detail: CheckDetail,
  answer: Partial<ChecksResponse> = {},
): Promise<VueWrapper> => {
  vi.mocked(fetchChecks).mockResolvedValue(buildChecksResponse(answer))
  vi.mocked(fetchCheckDetail).mockResolvedValue(detail)
  mounted = await mountChecks(`/checks/${detail.id}`)
  return mounted.wrapper
}

beforeEach(() => {
  layout = stubWindowLayout(32)
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
  vi.mocked(fetchCheckDetail).mockReset()
  vi.mocked(createChecks).mockReset()
  vi.mocked(cancelCheck).mockReset().mockResolvedValue()
})

afterEach(() => {
  useChecksStore().stopPolling()
  mounted?.wrapper.unmount()
  mounted = null
  layout.restore()
  document.body.innerHTML = ''
})

describe('CheckPanel', () => {
  it('shows everything sieb stores about an ended check', async () => {
    const panel = (await openPanel(DONE)).get('.check-panel')

    expect(panel.get('h2').text()).toBe('Check #2')
    expect(panel.get('[data-check-state="done"]').text()).toBe('Checked · proposal #12')
    expect(panel.get('a[href="/inbox/proposals/12"]').text()).toBe('#12')
    expect(panel.get('a[href="/checks/2?finding=7"]').text()).toBe('CVE-2099-10001')
    expect(panel.text()).toContain('Not affected')
    expect(panel.text()).toContain('Rejected')
    expect(panel.text()).toContain('Requested byalice')
    expect(panel.text()).toContain('Duration3m 07s')
    expect(panel.text()).toContain(`Image18-alpine${DIGEST}`)
    expect(panel.text()).toContain('Sourcegitlab.example.com/acme/shop@3f2a9c1')
    expect(panel.text()).toContain(`Commit${COMMIT}`)
    expect(panel.text()).toContain('Modelclaude-opus-5-5, <i>haiku</i>')
    expect(panel.text()).toContain('Turns8')
    expect(panel.text()).toContain('Tokens12.3K in · 1,104 out · 40K cache')
    expect(panel.text()).toContain('$0.42 API-equivalent estimate')
    expect(panel.find('[data-retry-check]').exists()).toBe(false)
  })

  it('shows the tier and both ends of an escalation', async () => {
    const settings = {
      confirmed: true,
      model: { value: 'opus', source: 'sieb' },
      effort: { value: 'high', source: 'sieb' },
      webHosts: null,
    } as const
    const escalated = (
      await openPanel(
        buildCheckDetail({
          ...DONE,
          settings,
          tier: 'rest',
          escalates: { checkId: 1, stored: true, proposalId: 11 },
        }),
      )
    ).get('.check-panel')

    expect(escalated.text()).toContain('TierRest ran with the escalation pair')
    expect(escalated.get('.check-escalation').text()).toBe(
      'Escalation Escalated from #1, re-checks proposal #11',
    )
    expect(escalated.findAll('.check-escalation a').map((link) => link.attributes('href'))).toEqual(
      ['/checks/1', '/inbox/proposals/11'],
    )

    mounted?.wrapper.unmount()
    const first = (
      await openPanel(buildCheckDetail({ ...DONE, settings, tier: 'critical', escalatedTo: 3 }))
    ).get('.check-panel')

    expect(first.text()).toContain('TierCritical or public')
    expect(first.get('.check-escalation a').attributes('href')).toBe('/checks/3')
  })

  it('says why sieb cancelled a check and shows no tier of an older one', async () => {
    const panel = (
      await openPanel(
        buildCheckDetail({
          ...DONE,
          state: 'cancelled',
          proposalId: null,
          proposalVerdict: null,
          proposalState: null,
          cancelReason: 'The finding was decided before the re-check started.',
        }),
      )
    ).get('.check-panel')

    expect(panel.text()).toContain('The finding was decided before the re-check started.')
    expect(panel.text()).not.toContain('Tier')
    expect(panel.find('.check-escalation').exists()).toBe(false)
  })

  it('renders the reply and every worker text as plain text', async () => {
    const panel = (
      await openPanel(
        buildCheckDetail({ ...DONE, state: 'failed', error: '<script>x</script> boom' }),
      )
    ).get('.check-panel')

    expect(panel.get('pre').text()).toBe(REPLY)
    expect(panel.text()).toContain('<script>x</script> boom')

    for (const tag of ['img', 'b', 'i', 'script']) {
      expect(panel.find(tag).exists()).toBe(false)
    }
  })

  it('names the branch without a commit and leaves out what is not stored', async () => {
    const view = await openPanel(
      buildCheckDetail({
        source: {
          repoUrl: 'https://github.com/acme/shop',
          revision: null,
          fromLabel: false,
          refKind: 'default_branch',
          ref: null,
        },
      }),
    )

    expect(view.get('.check-panel').text()).toContain('github.com/acme/shop, default branch')
    expect(view.get('.check-panel').text()).not.toContain('Commit')
    expect(view.find('#check-usage').exists()).toBe(false)
    expect(view.find('#check-reply').exists()).toBe(false)
  })

  it('cancels a queued check from the panel and reloads with the poll', async () => {
    const queued = buildCheckDetail({
      ...buildCheck({ id: 4 }),
      finishedAt: null,
      durationMs: null,
    })
    const view = await openPanel(queued, { queued: [buildCheck({ id: 4 })] })

    expect(view.get('.check-panel [data-check-state="queued"]').text()).toBe('Queued · #1')

    vi.mocked(fetchCheckDetail).mockResolvedValue({ ...queued, state: 'cancelled', position: null })
    vi.mocked(fetchChecks).mockResolvedValue(buildChecksResponse())
    await view
      .get('.check-panel [aria-label="Cancel the queued check of CVE-2099-10001"]')
      .trigger('click')
    await flushPromises()

    expect(cancelCheck).toHaveBeenCalledWith(4)
    expect(view.get('.check-panel [data-check-state]').text()).toBe('Check cancelled')
    expect(view.find('.check-panel [aria-label^="Cancel the"]').exists()).toBe(false)
  })

  it('offers Retry on an old failed check the poll no longer lists, only as the latest', async () => {
    const failed = buildCheckDetail({ id: 3, findingId: 6, state: 'failed', error: 'boom' })
    const view = await openPanel(failed)

    vi.mocked(createChecks).mockResolvedValue({
      queued: [buildCheck({ id: 9, findingId: 6 })],
      skipped: [],
    })
    await view.get('.check-panel [data-retry-check="3"]').trigger('click')
    await flushPromises()
    expect(createChecks).toHaveBeenCalledWith([6])

    vi.mocked(fetchCheckDetail).mockResolvedValue({ ...failed, latest: false })
    useDataVersionStore().bump()
    await flushPromises()
    expect(view.find('.check-panel [data-retry-check]').exists()).toBe(false)
  })

  it('explains an unknown or deleted check with the retention', async () => {
    vi.mocked(fetchChecks).mockResolvedValue(buildChecksResponse({ retentionDays: 90 }))
    vi.mocked(fetchCheckDetail).mockRejectedValue(
      new ApiError(404, { error: 'not_found' }, '/api/checks/77'),
    )
    mounted = await mountChecks('/checks/77')

    expect(mounted.wrapper.get('.check-panel [role="alert"]').text()).toBe(
      'Check #77 does not exist. Checks are deleted 90 days after they ended, their proposals stay.',
    )
    expect(mounted.wrapper.find('.check-panel button[aria-label="Close check"]').exists()).toBe(
      true,
    )
  })

  it('closes the finding panel above it before itself', async () => {
    const view = await openPanel(DONE)

    await view.get('a[href="/checks/2?finding=7"]').trigger('click')
    await flushPromises()
    await view.get('.check-panel').trigger('keydown', { key: 'Escape' })
    await flushPromises()
    expect(mounted?.router.currentRoute.value.path).toBe('/checks/2')

    await mounted?.router.replace('/checks/2')
    await view.get('.check-panel').trigger('keydown', { key: 'Escape' })
    await flushPromises()
    expect(mounted?.router.currentRoute.value.path).toBe('/checks')
  })

  it('returns focus to the link of an open check', async () => {
    const running = buildCheck({ id: 5, state: 'running', phase: 'preparing', position: null })
    const view = await openPanel(buildCheckDetail({ ...running }), { running: [running] })

    await view.get('.check-panel').trigger('keydown', { key: 'Escape' })
    await flushPromises()
    expect(document.activeElement?.getAttribute('data-check-link')).toBe('5')
  })

  it('follows a running check back into the queue', async () => {
    const running = buildCheck({ id: 5, state: 'running', phase: 'reporting', position: null })
    const queued = buildCheck({ id: 5, position: 1, workerReturns: 1 })
    const ahead = buildCheckDetail({ ...running, finishedAt: null, durationMs: null })
    const view = await openPanel(ahead, { running: [running] })

    expect(view.get('.check-panel [data-check-state]').text()).toContain('reporting')

    vi.mocked(fetchChecks).mockResolvedValue(buildChecksResponse({ queued: [queued] }))
    vi.mocked(fetchCheckDetail).mockResolvedValue(
      buildCheckDetail({ ...queued, finishedAt: null, durationMs: null }),
    )
    await useChecksStore().refresh()
    await flushPromises()

    const panel = view.get('.check-panel')

    expect(panel.get('[data-check-state]').text()).toBe('Queued · #1')
    expect(panel.get('.check-wait').text()).toBe(
      'Returned to the queue, worker stopped or lost, once',
    )
    expect(panel.text()).toContain('Startednot started')
    expect(panel.find('[aria-label="Cancel the queued check of CVE-2099-10001"]').exists()).toBe(
      true,
    )
  })
})
