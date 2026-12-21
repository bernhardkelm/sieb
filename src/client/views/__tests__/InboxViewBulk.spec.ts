import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { TooltipProvider } from 'reka-ui'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'

import type { InboxResponse } from '#core/inboxApiTypes.ts'
import type { InboxItem } from '#core/inbox/inboxItem.ts'
import { expiringItem, kevItem, proposalItem, reopenedItem } from '@/__tests__/inboxItemBuilders'
import { visibleText } from '@/__tests__/visibleText'
import { stubWindowLayout, type WindowLayout } from '@/__tests__/windowLayout'
import { fetchInbox, markInboxSeen } from '@/api/inboxApi'
import {
  bulkAcceptProposals,
  bulkRejectProposals,
  type BulkRunOptions,
  type BulkRunOutcome,
} from '@/api/proposalBulkApi'
import { inconclusiveNote, outdatedWarning } from '@/format/bulkProposalText'
import { NO_PROPOSALS, NONE_ACCEPTABLE, NOTHING_TO_SEE } from '@/components/inbox/inboxBulkTargets'
import { routes } from '@/router/routes'
import { useInboxStore } from '@/stores/inboxStore'
import { notifyError, notifyNotice, notifySuccess } from '@/toast/toastManager'

vi.mock('@/api/inboxApi', () => ({
  fetchInbox: vi.fn<() => Promise<InboxResponse>>(),
  markInboxSeen: vi.fn<typeof markInboxSeen>(),
}))
vi.mock('@/api/proposalBulkApi', () => ({
  bulkAcceptProposals: vi.fn<typeof bulkAcceptProposals>(),
  bulkRejectProposals: vi.fn<typeof bulkRejectProposals>(),
}))
vi.mock('@/api/labelsApi', () => ({
  fetchLabels: vi.fn<() => Promise<never>>(() => new Promise(() => {})),
}))
vi.mock('@/toast/toastManager', () => ({
  notifyError: vi.fn<(title: string, error: unknown) => void>(),
  notifySuccess: vi.fn<(title: string, description?: string) => void>(),
  notifyNotice: vi.fn<(title: string, description?: string) => void>(),
}))

const IMAGE = 'index.docker.io/library/nginx'
const FRESH = proposalItem(1, {
  currentDecisionIds: [{ imageRef: IMAGE, decisionId: 7, updatedAt: '2026-01-01T00:00:00.000Z' }],
})
const OUTDATED = proposalItem(5, { outdated: true })
const INCONCLUSIVE = proposalItem(6, { verdict: 'inconclusive' as typeof FRESH.verdict })
const KEV = kevItem(4)
const EXPIRING = expiringItem(3)
const ITEMS: InboxItem[] = [FRESH, reopenedItem(2), KEV, OUTDATED, INCONCLUSIVE, EXPIRING]

let layout: WindowLayout
let wrapper: VueWrapper | null = null

/**
 * Answers the Inbox with items.
 * @param {InboxItem[]} items - Items the API returns
 * @returns {void}
 */
const answerInbox = (items: InboxItem[]): void => {
  vi.mocked(fetchInbox).mockResolvedValue({
    items,
    counts: { proposal: 0, reopened: 0, expiring: 0, kev: 0, total: items.length },
  })
}

/**
 * Mounts the Inbox with the items.
 * @returns {Promise<void>} - Resolves once the Inbox rendered
 */
const mountInbox = async (): Promise<void> => {
  answerInbox(ITEMS)

  const pinia = createPinia()
  const router = createRouter({ history: createMemoryHistory(), routes })

  setActivePinia(pinia)
  await router.push('/inbox')
  await router.isReady()

  const host = defineComponent({
    setup: () => () => h(TooltipProvider, null, { default: () => h(RouterView) }),
  })

  wrapper = mount(host, { global: { plugins: [pinia, router] }, attachTo: document.body })
  await flushPromises()
}

/**
 * Presses a key on the focused element, as the browser dispatches it to the window.
 * @param {string} key - KeyboardEvent key
 * @returns {Promise<void>} - Resolves once settled
 */
const press = async (key: string): Promise<void> => {
  ;(document.activeElement ?? document.body).dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
  )
  await flushPromises()
}

/**
 * Checks the rows of items with a click on their checkbox.
 * @param {InboxItem[]} items - Items to check
 * @returns {Promise<void>} - Resolves once settled
 */
const check = async (...items: InboxItem[]): Promise<void> => {
  for (const item of items) {
    document
      .querySelector<HTMLElement>(`[data-inbox-key="${item.key}"] .row-checkbox`)!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await flushPromises()
  }
}

/**
 * Returns the button with a visible label, inside a container.
 * @param {string} label - Visible text
 * @param {string} within - Selector of the container
 * @returns {HTMLButtonElement} - Button
 */
const buttonOf = (label: string, within = 'body'): HTMLButtonElement =>
  [...document.querySelectorAll<HTMLButtonElement>(`${within} button`)].find(
    (button) => visibleText(button) === label,
  )!

/**
 * Returns the checked item keys.
 * @returns {string[]} - Keys in list order
 */
const checkedKeys = (): string[] =>
  [...document.querySelectorAll('.list-row.checked')].map((row) =>
    row.getAttribute('data-inbox-key')!,
  )

/** Bulk API call held open by a test, with the options the Inbox passed */
interface HeldRun {
  options: BulkRunOptions
  finish: (outcome: BulkRunOutcome) => void
}

/**
 * Holds the next bulk accept or reject open until the test finishes it.
 * @param {typeof bulkAcceptProposals | typeof bulkRejectProposals} api - Mocked API function
 * @returns {HeldRun} - Options of the call and the function that ends it
 */
const holdRun = (api: typeof bulkAcceptProposals | typeof bulkRejectProposals): HeldRun => {
  const held: HeldRun = { options: {}, finish: () => {} }

  vi.mocked(api).mockImplementation((...args: unknown[]) => {
    held.options = (args.at(-1) ?? {}) as BulkRunOptions

    return new Promise<BulkRunOutcome>((resolve) => {
      held.finish = resolve
    })
  })

  return held
}

/**
 * Returns the text of the progress status in the dialog.
 * @returns {string | undefined} - Status text
 */
const statusText = (): string | undefined =>
  document.querySelector('[role="dialog"] [role="status"]')?.textContent?.trim()

beforeEach(() => {
  layout = stubWindowLayout(32)
  HTMLElement.prototype.scrollIntoView = vi.fn<HTMLElement['scrollIntoView']>()
  vi.mocked(notifySuccess).mockClear()
  vi.mocked(notifyNotice).mockClear()
  vi.mocked(notifyError).mockClear()
  vi.mocked(bulkAcceptProposals).mockReset()
  vi.mocked(bulkRejectProposals).mockReset()
  vi.mocked(markInboxSeen)
    .mockReset()
    .mockResolvedValue({
      counts: { proposal: 0, reopened: 0, expiring: 0, kev: 0, total: 0 },
      ignored: [],
    })
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  layout.restore()
  document.body.innerHTML = ''
})

describe('InboxView bulk actions', () => {
  it('selects every item but the re-opened decision from the selection bar', async () => {
    await mountInbox()
    await check(KEV)

    buttonOf('Select all', '[role="toolbar"]').click()
    await flushPromises()

    expect(checkedKeys()).toEqual(
      [FRESH, KEV, OUTDATED, INCONCLUSIVE, EXPIRING].map((item) => item.key),
    )
    expect(document.querySelector('[role="toolbar"]')?.textContent).toContain('5 selected')
  })

  it('accepts the decidable proposals after the dialog and keeps the skipped ones checked', async () => {
    await mountInbox()
    await check(FRESH, KEV, OUTDATED, INCONCLUSIVE)
    vi.mocked(bulkAcceptProposals).mockResolvedValue({
      results: [
        { id: 1, vulnId: FRESH.vulnId, outcome: 'accepted' },
        { id: 5, vulnId: OUTDATED.vulnId, outcome: 'conflict' },
      ],
      error: null,
      stopped: false,
    })

    await press('a')

    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('Accept 2 proposals?')
    expect(visibleText(document.querySelector('[role="dialog"] .callout')!)).toBe(
      outdatedWarning(1),
    )
    expect(document.querySelector('.skip-note')?.textContent).toBe(inconclusiveNote(1))

    answerInbox(ITEMS.filter((item) => item !== FRESH))
    buttonOf('Accept 2', '[role="dialog"]').click()
    await flushPromises()

    expect(bulkAcceptProposals).toHaveBeenCalledExactlyOnceWith(
      [
        { id: 1, expectedDecisionIds: FRESH.currentDecisionIds },
        { id: 5, expectedDecisionIds: OUTDATED.currentDecisionIds },
      ],
      expect.any(Object),
    )
    expect(notifySuccess).toHaveBeenCalledExactlyOnceWith(
      'Accepted 1, skipped 1 (changed meanwhile)',
      `${OUTDATED.vulnId} changed meanwhile`,
    )
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(checkedKeys()).toEqual([KEV.key, OUTDATED.key, INCONCLUSIVE.key])
  })

  it('accepts a selection of only outdated proposals', async () => {
    await mountInbox()
    await check(OUTDATED)
    vi.mocked(bulkAcceptProposals).mockResolvedValue({
      results: [{ id: 5, vulnId: OUTDATED.vulnId, outcome: 'accepted' }],
      error: null,
      stopped: false,
    })

    buttonOf('Accept 1', '[role="toolbar"]').click()
    await flushPromises()

    expect(document.querySelector('.skip-note')).toBeNull()

    answerInbox(ITEMS.filter((item) => item !== OUTDATED))
    buttonOf('Accept 1', '[role="dialog"]').click()
    await flushPromises()

    expect(notifySuccess).toHaveBeenCalledExactlyOnceWith('Accepted 1', undefined)
    expect(checkedKeys()).toEqual([])
  })

  it('sends the decisions shown when the dialog opened, not those of a later refetch', async () => {
    await mountInbox()
    await check(FRESH)
    vi.mocked(bulkAcceptProposals).mockResolvedValue({
      results: [{ id: 1, vulnId: FRESH.vulnId, outcome: 'conflict' }],
      error: null,
      stopped: false,
    })

    await press('a')
    expect(document.querySelector('[role="dialog"] .callout')).toBeNull()

    answerInbox([
      {
        ...FRESH,
        outdated: true,
        currentDecisionIds: [
          { imageRef: IMAGE, decisionId: 7, updatedAt: '2026-01-02T00:00:00.000Z' },
        ],
      },
    ])
    await useInboxStore().refresh()
    buttonOf('Accept 1', '[role="dialog"]').click()
    await flushPromises()

    expect(bulkAcceptProposals).toHaveBeenCalledExactlyOnceWith(
      [{ id: 1, expectedDecisionIds: FRESH.currentDecisionIds }],
      expect.any(Object),
    )
  })

  it('rejects the checked proposals with one reason from the summary button', async () => {
    await mountInbox()
    await check(FRESH, OUTDATED)
    vi.mocked(bulkRejectProposals).mockResolvedValue({
      results: [
        { id: 1, vulnId: FRESH.vulnId, outcome: 'rejected' },
        { id: 5, vulnId: OUTDATED.vulnId, outcome: 'rejected' },
      ],
      error: null,
      stopped: false,
    })

    buttonOf('Reject 2', '.list-summary').click()
    await flushPromises()

    const dialog = document.querySelector('[role="dialog"]')!
    const reason = dialog.querySelector('textarea')!

    expect(dialog.textContent).toContain('Reject 2 proposals?')

    reason.value = 'Parser reachable through the upload endpoint'
    reason.dispatchEvent(new Event('input'))
    answerInbox(ITEMS.filter((item) => item !== FRESH && item !== OUTDATED))
    buttonOf('Reject 2', '[role="dialog"]').click()
    await flushPromises()

    expect(bulkRejectProposals).toHaveBeenCalledExactlyOnceWith(
      [1, 5],
      'Parser reachable through the upload endpoint',
      expect.any(Object),
    )
    expect(notifySuccess).toHaveBeenCalledExactlyOnceWith('Rejected 2', undefined)
    expect(checkedKeys()).toEqual([])
  })

  it('shows the progress in the dialog and stops after the current request', async () => {
    await mountInbox()
    await check(FRESH, OUTDATED)
    const run = holdRun(bulkAcceptProposals)

    await press('a')
    buttonOf('Accept 2', '[role="dialog"]').click()
    await flushPromises()
    run.options.onProgress?.(1, 2)
    await flushPromises()

    const dialog = document.querySelector('[role="dialog"]')!
    const stop = buttonOf('Stop', '[role="dialog"]')

    expect(dialog.textContent).toContain('Accepting 2 proposals')
    expect(dialog.querySelector('[role="progressbar"]')?.getAttribute('aria-valuetext')).toBe(
      '1 of 2',
    )
    expect(statusText()).toBe('Accepting 1 of 2 proposals…')
    expect(document.activeElement).toBe(stop)

    await press('Escape')
    expect(document.querySelector('[role="dialog"]')).not.toBeNull()

    stop.click()
    await flushPromises()

    expect(run.options.shouldStop?.()).toBe(true)
    expect(statusText()).toBe('Stopping after the current request…')

    answerInbox(ITEMS.filter((item) => item !== FRESH))
    run.finish({
      results: [{ id: 1, vulnId: FRESH.vulnId, outcome: 'accepted' }],
      error: null,
      stopped: true,
    })
    await flushPromises()

    expect(notifySuccess).toHaveBeenCalledExactlyOnceWith(
      'Accepted 1, stopped with 1 left',
      undefined,
    )
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(checkedKeys()).toEqual([OUTDATED.key])
  })

  it('reports the accepted proposals and the failure when a later request fails', async () => {
    await mountInbox()
    await check(FRESH, OUTDATED)
    const failure = new Error('offline')

    vi.mocked(bulkAcceptProposals).mockResolvedValue({
      results: [{ id: 1, vulnId: FRESH.vulnId, outcome: 'accepted' }],
      error: failure,
      stopped: false,
    })

    await press('a')
    answerInbox(ITEMS.filter((item) => item !== FRESH))
    buttonOf('Accept 2', '[role="dialog"]').click()
    await flushPromises()

    expect(notifySuccess).toHaveBeenCalledExactlyOnceWith('Accepted 1', undefined)
    expect(notifyError).toHaveBeenCalledExactlyOnceWith('1 proposal not accepted', failure)
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(checkedKeys()).toEqual([OUTDATED.key])
  })

  it('keeps the reject dialog with its reason when the first request fails', async () => {
    await mountInbox()
    await check(FRESH, OUTDATED)
    const run = holdRun(bulkRejectProposals)

    buttonOf('Reject 2', '.list-summary').click()
    await flushPromises()

    const reason = document.querySelector<HTMLTextAreaElement>('[role="dialog"] textarea')!

    reason.value = 'Parser reachable through the upload endpoint'
    reason.dispatchEvent(new Event('input'))
    buttonOf('Reject 2', '[role="dialog"]').click()
    await flushPromises()

    expect(statusText()).toBe('Rejecting 0 of 2 proposals…')
    expect(document.activeElement).toBe(buttonOf('Stop', '[role="dialog"]'))

    run.finish({ results: [], error: new Error('offline'), stopped: false })
    await flushPromises()

    expect(notifyError).toHaveBeenCalledExactlyOnceWith(
      '2 proposals not rejected',
      expect.any(Error),
    )
    expect(document.querySelector('[role="dialog"] [role="status"]')).toBeNull()
    expect(document.activeElement).toBe(reason)
    expect(reason.value).toBe('Parser reachable through the upload endpoint')
    expect(checkedKeys()).toEqual([FRESH.key, OUTDATED.key])
  })

  it('marks the checked expiring and KEV items as seen in one toast', async () => {
    await mountInbox()
    await check(FRESH, KEV, EXPIRING)

    buttonOf('Mark seen 2', '[role="toolbar"]').click()
    await flushPromises()

    expect(markInboxSeen).toHaveBeenCalledExactlyOnceWith([KEV.key, EXPIRING.key])
    expect(notifySuccess).toHaveBeenCalledExactlyOnceWith('Marked 2 as seen', undefined)
    expect(checkedKeys()).toEqual([FRESH.key])
  })

  it('disables the actions that do not apply to the selection with a reason', async () => {
    await mountInbox()
    await check(KEV)

    const accept = buttonOf('Accept', '[role="toolbar"]')

    expect(accept.getAttribute('aria-disabled')).toBe('true')
    expect(accept.title).toBe(NO_PROPOSALS)
    expect(buttonOf('Reject', '.list-summary').title).toBe(NO_PROPOSALS)
    expect(buttonOf('Mark seen 1', '[role="toolbar"]').hasAttribute('aria-disabled')).toBe(false)

    await press('a')
    expect(notifyNotice).toHaveBeenCalledExactlyOnceWith('Not available', NO_PROPOSALS)
    expect(document.querySelector('[role="dialog"]')).toBeNull()

    await check(KEV, INCONCLUSIVE)

    expect(buttonOf('Accept', '[role="toolbar"]').title).toBe(NONE_ACCEPTABLE)
    expect(buttonOf('Reject 1', '[role="toolbar"]').hasAttribute('aria-disabled')).toBe(false)
    expect(buttonOf('Mark seen', '[role="toolbar"]').title).toBe(NOTHING_TO_SEE)

    await press('s')
    expect(markInboxSeen).not.toHaveBeenCalled()
  })

  it('counts the items each action acts on and names the skipped ones', async () => {
    await mountInbox()
    await check(FRESH, KEV, INCONCLUSIVE, EXPIRING)

    for (const within of ['[role="toolbar"]', '.list-summary']) {
      const accept = buttonOf('Accept 1', within)
      const reject = buttonOf('Reject 2', within)
      const seen = buttonOf('Mark seen 2', within)

      expect(accept.getAttribute('aria-label')).toBe('Accept 1 proposal')
      expect(accept.title).toBe(`1 of 4 selected. ${NO_PROPOSALS}. ${NONE_ACCEPTABLE}.`)
      expect(reject.getAttribute('aria-label')).toBe('Reject 2 proposals')
      expect(reject.title).toBe(`2 of 4 selected. ${NO_PROPOSALS}.`)
      expect(seen.getAttribute('aria-label')).toBe('Mark seen 2 items')
      expect(seen.title).toBe(`2 of 4 selected. ${NOTHING_TO_SEE}.`)
    }

    await check(KEV, EXPIRING)

    const reject = buttonOf('Reject 2', '[role="toolbar"]')

    expect(reject.title).toBe('')
    expect(buttonOf('Accept 1', '[role="toolbar"]').title).toBe(
      `1 of 2 selected. ${NONE_ACCEPTABLE}.`,
    )
  })

  it('reports a batch without writes as a notice', async () => {
    await mountInbox()
    await check(FRESH)
    vi.mocked(bulkAcceptProposals).mockResolvedValue({
      results: [{ id: 1, vulnId: FRESH.vulnId, outcome: 'conflict' }],
      error: null,
      stopped: false,
    })

    await press('a')
    buttonOf('Accept 1', '[role="dialog"]').click()
    await flushPromises()

    expect(notifySuccess).not.toHaveBeenCalled()
    expect(notifyNotice).toHaveBeenCalledExactlyOnceWith(
      'Accepted 0, skipped 1 (changed meanwhile)',
      `${FRESH.vulnId} changed meanwhile`,
    )
    expect(checkedKeys()).toEqual([FRESH.key])
  })
})
