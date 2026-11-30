import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { CheckHistoryResponse, ChecksResponse } from '#core/check.ts'
import { buildCheck, buildChecksResponse } from '@/__tests__/checkBuilders'
import { mountChecks } from '@/__tests__/mountChecks'
import { stubWindowLayout, type WindowLayout } from '@/__tests__/windowLayout'
import { cancelCheck, fetchChecks } from '@/api/checksApi'
import { useChecksStore } from '@/stores/checksStore'

vi.mock('@/api/checksApi', () => ({
  fetchChecks: vi.fn<() => Promise<ChecksResponse>>(),
  fetchCheckHistory: vi.fn<() => Promise<CheckHistoryResponse>>(async () => ({
    checks: [],
    next: null,
  })),
  fetchCheckDetail: vi.fn<() => Promise<never>>(() => new Promise(() => {})),
  createChecks: vi.fn<() => Promise<never>>(),
  cancelCheck: vi.fn<(id: number) => Promise<void>>(),
  resumeChecks: vi.fn<() => Promise<void>>(),
}))
vi.mock('@/api/checkUsageApi', () => ({
  fetchCheckUsage: vi.fn<() => Promise<never>>(() => new Promise(() => {})),
}))
vi.mock('@/toast/toastManager', () => ({
  notifyError: vi.fn<(title: string, error: unknown) => void>(),
  notifySuccess: vi.fn<(title: string, description?: string) => void>(),
  notifyNotice: vi.fn<(title: string, description?: string) => void>(),
}))

const FIRST = buildCheck({
  id: 3,
  findingId: 8,
  vulnId: 'CVE-2099-10008',
  state: 'running',
  phase: 'investigating',
  position: null,
  startedAt: '2026-06-01T11:59:00.000Z',
})
const SECOND = buildCheck({ ...FIRST, id: 4, findingId: 9, vulnId: 'CVE-2099-10009' })
const QUEUED = buildCheck({ id: 5, findingId: 10, vulnId: 'CVE-2099-10010' })
const OTHER_IMAGE = 'ghcr.io/acme/nginx'
const SECTION = '[aria-labelledby="checks-running"]'

let layout: WindowLayout
let wrapper: VueWrapper | null = null

/**
 * Mounts the Checks page with a checks answer.
 * @param {Partial<ChecksResponse>} answer - Checks answer fields
 * @returns {Promise<VueWrapper>} - Wrapper
 */
const mountView = async (answer: Partial<ChecksResponse>): Promise<VueWrapper> => {
  vi.mocked(fetchChecks).mockResolvedValue(buildChecksResponse(answer))
  wrapper = (await mountChecks()).wrapper
  return wrapper
}

beforeEach(() => {
  layout = stubWindowLayout(32)
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
  vi.mocked(cancelCheck).mockReset().mockResolvedValue()
})

afterEach(() => {
  useChecksStore().stopPolling()
  wrapper?.unmount()
  wrapper = null
  layout.restore()
  document.body.innerHTML = ''
})

describe('running checks', () => {
  it('lists every running check with its own phase, link and cancel', async () => {
    const view = await mountView({
      concurrency: 2,
      running: [FIRST, { ...SECOND, phase: 'reporting' }],
      queued: [QUEUED],
    })
    const section = view.get(SECTION)

    expect(section.get('h2').text()).toMatch(/^Running\s+2 of 2/)
    expect(section.findAll('[data-check-state="running"]').map((chip) => chip.text())).toEqual([
      expect.stringContaining('investigating'),
      expect.stringContaining('reporting'),
    ])
    expect(section.findAll('ul > li')).toHaveLength(2)
    expect(section.findAll('[data-check-link]').map((l) => l.attributes('aria-label'))).toEqual([
      'Open check #3 of CVE-2099-10008',
      'Open check #4 of CVE-2099-10009',
    ])
    expect(section.findAll('button').map((b) => b.attributes('aria-label'))).toEqual([
      'Cancel the running check of CVE-2099-10008 in index.docker.io/library/nginx',
      'Cancel the running check of CVE-2099-10009 in index.docker.io/library/nginx',
    ])
  })

  it.each([
    ['running', { running: [FIRST, { ...SECOND, vulnId: FIRST.vulnId, imageRef: OTHER_IMAGE }] }],
    ['queued', { queued: [QUEUED, { ...QUEUED, id: 6, imageRef: OTHER_IMAGE }] }],
  ])('tells the cancels of one CVE on two images apart, %s', async (state, answer) => {
    const view = await mountView({ concurrency: 2, ...answer })
    const labels = view
      .findAll('button[aria-label^="Cancel the"]')
      .map((button) => button.attributes('aria-label'))
    const { vulnId } = state === 'running' ? FIRST : QUEUED

    expect(labels).toEqual([
      `Cancel the ${state} check of ${vulnId} in ${FIRST.imageRef}`,
      `Cancel the ${state} check of ${vulnId} in ${OTHER_IMAGE}`,
    ])
  })

  it('names no number with one at a time and the plain one above a lowered value', async () => {
    const view = await mountView({ running: [FIRST] })

    expect(view.get(`${SECTION} h2`).text()).toMatch(/^Running\s+Worker online$/)

    vi.mocked(fetchChecks).mockResolvedValue(buildChecksResponse({ running: [FIRST, SECOND] }))
    await useChecksStore().refresh()
    await flushPromises()
    expect(view.get(`${SECTION} h2`).text()).toMatch(/^Running\s+2\s+Worker online$/)
  })

  it('shows the idle text and the free slots when nothing runs', async () => {
    const view = await mountView({ concurrency: 2, queued: [QUEUED] })

    expect(view.get(SECTION).text()).toMatch(/^Running\s+0 of 2/)
    expect(view.get(SECTION).text()).toContain('Nothing running, the worker picks up the next')
    expect(view.find(`${SECTION} ul`).exists()).toBe(false)
  })

  it('cancels only the check it asked about', async () => {
    const view = await mountView({ concurrency: 2, running: [FIRST, SECOND] })

    await view
      .get(
        '[aria-label="Cancel the running check of CVE-2099-10009 in index.docker.io/library/nginx"]',
      )
      .trigger('click')
    await flushPromises()

    const dialog = document.body.querySelector<HTMLElement>('[role="alertdialog"]')!

    expect(dialog.textContent).toContain('Cancel this running check?')
    expect(dialog.textContent).toContain('CVE-2099-10009')
    ;[...dialog.querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === 'Cancel check')!
      .click()
    await flushPromises()
    expect(cancelCheck).toHaveBeenCalledExactlyOnceWith(4)
  })

  it('keeps the focus on the row of a check while another one ends', async () => {
    const view = await mountView({ concurrency: 2, running: [FIRST, SECOND] })
    const button = view.get(
      '[aria-label="Cancel the running check of CVE-2099-10009 in index.docker.io/library/nginx"]',
    )

    ;(button.element as HTMLElement).focus()
    vi.mocked(fetchChecks).mockResolvedValue(
      buildChecksResponse({ concurrency: 2, running: [SECOND], recent: [FIRST] }),
    )
    await useChecksStore().refresh()
    await flushPromises()

    expect(document.activeElement).toBe(button.element)
  })
})
