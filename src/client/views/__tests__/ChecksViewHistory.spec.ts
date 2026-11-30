import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { CheckView, ChecksResponse } from '#core/check.ts'
import { buildCheck, buildCheckDetail, buildChecksResponse } from '@/__tests__/checkBuilders'
import { mountChecks, type ChecksMount } from '@/__tests__/mountChecks'
import { stubWindowLayout, type WindowLayout } from '@/__tests__/windowLayout'
import { fetchCheckDetail, fetchCheckHistory, fetchChecks } from '@/api/checksApi'
import { useChecksStore } from '@/stores/checksStore'
import { useMeStore } from '@/stores/meStore'

vi.mock('@/api/checkUsageApi', () => ({
  fetchCheckUsage: vi.fn<() => Promise<never>>(() => new Promise(() => {})),
}))
vi.mock('@/api/checksApi', () => ({
  fetchChecks: vi.fn<() => Promise<ChecksResponse>>(),
  fetchCheckHistory: vi.fn<typeof fetchCheckHistory>(),
  fetchCheckDetail: vi.fn<typeof fetchCheckDetail>(),
}))

const COUNT = 300
const ROW = 32

/**
 * Builds the history of COUNT checks: every third failed, every second by bob.
 * @returns {CheckView[]} - Checks, newest first
 */
const buildHistory = (): CheckView[] =>
  Array.from({ length: COUNT }, (_, index) => {
    const id = COUNT - index

    return buildCheck({
      id,
      findingId: id,
      vulnId: `CVE-2099-${20000 + id}`,
      requestedBy: id % 2 === 0 ? 'bob' : 'alice',
      state: id % 3 === 0 ? 'failed' : 'done',
      position: null,
      durationMs: id * 1000,
      finishedAt: new Date(Date.UTC(2026, 0, 1) + id * 1000).toISOString(),
    })
  })

let layout: WindowLayout
let mounted: ChecksMount

/**
 * Mounts the page with the history loaded.
 * @param {string} path - Starting path
 * @returns {Promise<void>} - Resolves once settled
 */
const open = async (path = '/checks'): Promise<void> => {
  mounted = await mountChecks(path)
  useMeStore().username = 'alice'
  await flushPromises()
}

/**
 * Presses a key on the focused element.
 * @param {string} key - KeyboardEvent key
 * @returns {Promise<void>} - Resolves once navigation and focus settled
 */
const press = async (key: string): Promise<void> => {
  const target = document.activeElement ?? document.body

  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  await flushPromises()
}

/**
 * Returns the check id of the focused row.
 * @returns {string | null} - Check id, null when no row has focus
 */
const focusedCheck = (): string | null =>
  document.activeElement?.getAttribute('data-check-id') ?? null

/**
 * Returns the text of the list summary.
 * @returns {string | undefined} - Text
 */
const summary = (): string | undefined =>
  document.querySelector('.list-summary')?.textContent?.trim()

beforeEach(() => {
  layout = stubWindowLayout(ROW)

  const checks = buildHistory()

  vi.mocked(fetchChecks).mockResolvedValue(buildChecksResponse({ recent: checks.slice(0, 50) }))
  vi.mocked(fetchCheckHistory).mockReset()
  vi.mocked(fetchCheckHistory).mockResolvedValueOnce({ checks: checks.slice(0, 250), next: 'a' })
  vi.mocked(fetchCheckHistory).mockResolvedValue({ checks: checks.slice(250), next: null })
  vi.mocked(fetchCheckDetail).mockImplementation(async (id) => buildCheckDetail({ id }))
})

afterEach(() => {
  useChecksStore().stopPolling()
  mounted.wrapper.unmount()
  layout.restore()
  document.body.innerHTML = ''
})

describe('Checks history', () => {
  it('renders a window of rows of the whole history', async () => {
    await open()

    const grid = document.querySelector('[role="treegrid"]')

    expect(document.querySelectorAll('.check-row').length).toBeLessThan(60)
    expect(grid?.getAttribute('aria-rowcount')).toBe(String(COUNT + 1))
    expect(summary()).toContain('300 ended checks · kept for 180 days')
  })

  it('opens a check by keyboard, follows the cursor, and returns focus on Escape', async () => {
    await open()
    await press('j')
    expect(focusedCheck()).toBe('299')

    await press('Enter')
    expect(mounted.router.currentRoute.value.fullPath).toBe('/checks/299')
    expect(document.activeElement?.classList.contains('check-panel')).toBe(true)

    await press('j')
    expect(mounted.router.currentRoute.value.fullPath).toBe('/checks/298')
    expect(document.activeElement?.classList.contains('check-panel')).toBe(true)
    expect(document.querySelector('.check-panel h2')?.textContent).toBe('Check #298')

    await press('Escape')
    expect(mounted.router.currentRoute.value.fullPath).toBe('/checks')
    expect(document.querySelector('.check-panel')).toBeNull()
    expect(focusedCheck()).toBe('298')
  })

  it('puts the cursor on the row of a check opened by link', async () => {
    await open('/checks/7')

    expect(document.querySelector('.check-panel')).not.toBeNull()
    expect(document.querySelector('[aria-selected="true"]')?.getAttribute('data-check-id')).toBe(
      '7',
    )
    expect(layout.scrollY()).toBeGreaterThan(0)

    await press('Escape')
    expect(focusedCheck()).toBe('7')
  })

  it('reaches the last row with End', async () => {
    await open()
    await press('End')

    expect(focusedCheck()).toBe('1')
    expect(layout.scrollY()).toBeGreaterThan(COUNT * ROW - 1000)
  })

  it('filters by the query and keeps filters and sort while a check is open', async () => {
    await open('/checks?state=failed&mine=1&sort=durationMs&dir=asc')

    expect(summary()).toMatch(/^50 of 300 ended checks · kept for 180 days · sorted by Duration/)
    expect(document.querySelector('.check-row')?.getAttribute('data-check-id')).toBe('3')

    await press('Enter')
    expect(mounted.router.currentRoute.value.fullPath).toBe(
      '/checks/3?state=failed&mine=1&sort=durationMs&dir=asc',
    )
  })

  it('searches CVE and check number and offers a reset without matches', async () => {
    await open()

    const search = document.querySelector<HTMLInputElement>('[role="search"] input')!

    search.value = 'cve-2099-20042'
    search.dispatchEvent(new Event('input'))
    await flushPromises()
    expect(summary()).toContain('1 of 300 ended checks')
    expect(mounted.router.currentRoute.value.query).toEqual({ q: 'cve-2099-20042' })

    search.value = 'no such check'
    search.dispatchEvent(new Event('input'))
    await flushPromises()
    expect(document.body.textContent).toContain('No checks match these filters.')
  })
})
