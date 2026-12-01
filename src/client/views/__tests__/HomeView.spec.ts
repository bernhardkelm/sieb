import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { buildDecision, buildFindingView } from '#core/__tests__/coreBuilders.ts'
import type { LabelsResponse } from '#core/findingApiTypes.ts'
import type { FindingView } from '#core/findingView.ts'
import type { HomeAction } from '#core/homeApiTypes.ts'
import { fetchFindings } from '@/api/findingsApi'
import { fetchHome } from '@/api/homeApi'
import { fetchLabels } from '@/api/labelsApi'
import { fetchStats } from '@/api/statsApi'
import { mountWithRouter, type RoutedMount } from '@/__tests__/mountWithRouter'
import { buildStatsResponse } from '@/__tests__/statsBuilders'
import { useLabelsStore } from '@/stores/labelsStore'
import { useSyncStore } from '@/stores/syncStore'
import HomeView from '@/views/HomeView.vue'

vi.mock('@/api/findingsApi', () => ({ fetchFindings: vi.fn<() => unknown>() }))
vi.mock('@/api/homeApi', () => ({ fetchHome: vi.fn<() => unknown>() }))
vi.mock('@/api/labelsApi', () => ({ fetchLabels: vi.fn<() => unknown>() }))
vi.mock('@/api/statsApi', () => ({ fetchStats: vi.fn<() => unknown>() }))

const DAY_MS = 24 * 60 * 60 * 1000
const LABELS: LabelsResponse = { exposure: true, owners: [], kev: 'cisa' }

let mounted: RoutedMount | null = null

/**
 * Builds a finding with a planned fix.
 * @param {number} id - Finding and decision id
 * @param {number} inDays - Due day from now
 * @param {Partial<FindingView>} overrides - Finding fields
 * @returns {FindingView} - Finding
 */
const planned = (id: number, inDays: number, overrides: Partial<FindingView> = {}): FindingView => {
  const expiresAt = new Date(Date.now() + inDays * DAY_MS).toISOString()

  return buildFindingView({
    id,
    vulnId: `CVE-2099-${id}`,
    imageRef: `registry.example.com/${id}`,
    exposure: 'public',
    kev: true,
    decision: buildDecision({ id, status: 'fix_planned', expiresAt, reason: 'by hand' }),
    effective: inDays < 0 ? { state: 'expired', expiresAt } : { state: 'fix_planned' },
    inInbox: inDays < 0,
    ...overrides,
  })
}

/**
 * Mounts Home with loaded data.
 * @param {FindingView[]} findings - Findings
 * @param {HomeAction[]} actions - Patch actions
 * @param {LabelsResponse} labels - Labels
 * @returns {Promise<RoutedMount>} - Mounted view
 */
const mountHome = async (
  findings: FindingView[],
  actions: HomeAction[] = [],
  labels: LabelsResponse = LABELS,
): Promise<RoutedMount> => {
  vi.mocked(fetchFindings).mockResolvedValue(findings)
  vi.mocked(fetchHome).mockResolvedValue({ actions })
  vi.mocked(fetchLabels).mockResolvedValue(labels)
  mounted = await mountWithRouter(HomeView, '/home')
  await useLabelsStore().ensureLoaded()
  await flushPromises()

  return mounted
}

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: false }))
  vi.mocked(fetchStats).mockResolvedValue(buildStatsResponse({ accepted: 4, notAffected: 9 }))
})

afterEach(() => {
  mounted?.wrapper.unmount()
  mounted = null
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

describe('HomeView', () => {
  it('shows a planned fix past its date as overdue work, not as undecided', async () => {
    const { wrapper } = await mountHome([planned(1, -3)])

    expect(wrapper.get('.hero').text()).toBe('1')
    expect(wrapper.get('.work-legend .undecided .value').text()).toBe('0')
    expect(wrapper.get('.group').text()).toContain('Overdue')
    expect(wrapper.get('[data-todo-row]').text()).toContain('3d overdue')
    expect(wrapper.get('.decided').text()).toBe('4 accepted · 9 not affected')
  })

  it('shows hostile proposal text as plain, flattened and cut text', async () => {
    const action = `<img src=x onerror="alert(1)">‮ ${'A'.repeat(5000)}`
    const { wrapper } = await mountHome([planned(1, 3)], [{ decisionId: 1, action }])
    const row = wrapper.get('[data-todo-row]')

    expect(row.find('img').exists()).toBe(false)
    expect(row.get('.clamp').text()).toContain('<img src=x onerror="alert(1)">')
    expect(row.get('.clamp').text()).not.toContain('‮')
    expect(row.get('.clamp').text().length).toBeLessThanOrEqual(160)
  })

  it('has one column and no exposure or KEV without those labels', async () => {
    const { wrapper, router } = await mountHome([planned(1, 3)], [], {
      exposure: false,
      owners: [],
      kev: 'none',
    })

    expect(wrapper.findAll('.grid thead th')).toHaveLength(1)
    expect(wrapper.find('.exposure-chip').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('KEV')

    await wrapper.get('.grid button').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.exp).toBeUndefined()
    expect(wrapper.find('.filter-chip').exists()).toBe(true)
  })

  it('filters the lists by a cell and clears them with a second press', async () => {
    const { wrapper, router } = await mountHome([
      planned(1, 3, { severity: 'High' }),
      planned(2, 3, { severity: 'Low' }),
    ])
    const cell = wrapper.findAll('.grid button')[0]!

    await cell.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ sev: 'high', exp: 'public' })
    expect(wrapper.findAll('[data-todo-row]')).toHaveLength(1)

    await cell.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({})
    expect(wrapper.findAll('[data-todo-row]')).toHaveLength(2)
  })

  it('shows the loading error with a retry, and that nothing synced yet', async () => {
    vi.mocked(fetchFindings).mockRejectedValueOnce(new Error('offline'))
    vi.mocked(fetchHome).mockResolvedValue({ actions: [] })
    vi.mocked(fetchLabels).mockResolvedValue(LABELS)
    mounted = await mountWithRouter(HomeView, '/home')
    await flushPromises()
    expect(mounted.wrapper.text()).toContain('Could not load findings: offline')
    mounted.wrapper.unmount()

    const { wrapper } = await mountHome([])

    useSyncStore().status = { run: null, running: false, lastFinished: null, kevFeed: null }
    await flushPromises()
    expect(wrapper.text()).toContain('No sync yet')
  })

  it('keeps the lists when only the Home data fails to load', async () => {
    vi.mocked(fetchStats).mockRejectedValue(new Error('offline'))

    const { wrapper } = await mountHome([planned(1, 3)])

    expect(wrapper.get('[data-todo-row]').text()).toContain('by hand')
    expect(wrapper.text()).toContain('Could not load the history: offline')
  })
})
