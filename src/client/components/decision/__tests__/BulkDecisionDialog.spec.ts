import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import BulkDecisionDialog from '@/components/decision/BulkDecisionDialog.vue'
import type { BulkTarget } from '@/components/decision/bulkTargets'
import type { DecisionFormValue } from '@/components/decision/decisionFormModel'
import type { BulkRunOptions } from '@/api/proposalBulkApi'

const bulkDecide =
  vi.fn<
    (targets: BulkTarget[], value: DecisionFormValue, options?: BulkRunOptions) => Promise<unknown>
  >()

vi.mock('@/composables/useDecisionCommands', () => ({
  useDecisionCommands: () => ({ bulkDecide }),
}))

const TARGETS: BulkTarget[] = [
  {
    vulnId: 'CVE-2025-1000',
    imageRefs: ['index.docker.io/library/nginx', 'index.docker.io/library/redis'],
  },
]

/**
 * Mounts the open dialog attached to the document and waits for its auto focus.
 * @param {Record<string, unknown>} props - Dialog props besides open and targets
 * @returns {Promise<VueWrapper>} - Mounted dialog
 */
const mountDialog = async (props: Record<string, unknown> = {}): Promise<VueWrapper> => {
  const wrapper = mount(BulkDecisionDialog, {
    props: { open: true, targets: TARGETS, ...props },
    attachTo: document.body,
  })

  await flushPromises()
  return wrapper
}

/**
 * Returns the label of the checked status option.
 * @returns {string | undefined} - Label, undefined when none is checked
 */
const checkedStatus = (): string | undefined =>
  document.querySelector('[role="radio"][aria-checked="true"]')?.textContent?.trim()

const TWO_CVES: BulkTarget[] = [
  TARGETS[0]!,
  { vulnId: 'CVE-2025-2000', imageRefs: ['index.docker.io/library/nginx'] },
]

/**
 * Submits the form with a reason on Cmd+Enter.
 * @returns {Promise<HTMLTextAreaElement>} - Reason field
 */
const submitReason = async (): Promise<HTMLTextAreaElement> => {
  const reason = document.querySelector('textarea')!

  reason.value = 'Not reachable'
  reason.dispatchEvent(new Event('input'))
  reason.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true }))
  await flushPromises()

  return reason
}

/**
 * Holds the next bulk decide open until the test ends it.
 * @returns {{ options: () => BulkRunOptions, finish: (value: unknown) => void, fail: (error: unknown) => void }} - Options and the functions that end it
 */
const holdDecide = (): {
  options: () => BulkRunOptions
  finish: (value: unknown) => void
  fail: (error: unknown) => void
} => {
  let options: BulkRunOptions = {}
  let finish: (value: unknown) => void = () => {}
  let fail: (error: unknown) => void = () => {}

  bulkDecide.mockImplementation((_targets, _value, runOptions = {}) => {
    options = runOptions

    return new Promise((resolve, reject) => {
      finish = resolve
      fail = reject
    })
  })

  return { options: () => options, finish: (value) => finish(value), fail: (error) => fail(error) }
}

afterEach(() => {
  bulkDecide.mockReset()
  document.body.innerHTML = ''
})

describe('BulkDecisionDialog', () => {
  it('preselects the given status and focuses the reason', async () => {
    await mountDialog({ status: 'fix_planned' })

    expect(checkedStatus()).toBe('Fix planned')
    expect(document.activeElement).toBe(document.querySelector('textarea'))
  })

  it('preselects no status without one and asks for it on Cmd+Enter', async () => {
    await mountDialog()
    const reason = document.querySelector('textarea')!

    expect(checkedStatus()).toBeUndefined()

    reason.value = 'Not reachable'
    reason.dispatchEvent(new Event('input'))
    reason.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true }),
    )
    await flushPromises()

    expect(bulkDecide).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('Choose a status.')
    expect(document.activeElement?.getAttribute('role')).toBe('radio')
  })

  it('decides every target on Cmd+Enter and closes', async () => {
    bulkDecide.mockResolvedValue({ created: [], skipped: [] })
    const wrapper = await mountDialog({ status: 'accepted' })
    const reason = document.querySelector('textarea')!

    reason.value = 'Not reachable'
    reason.dispatchEvent(new Event('input'))
    reason.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true }),
    )
    await flushPromises()

    expect(bulkDecide).toHaveBeenCalledWith(
      TARGETS,
      expect.objectContaining({ status: 'accepted', reason: 'Not reachable', scope: 'image' }),
      expect.any(Object),
    )
    expect(wrapper.emitted('update:open')).toEqual([[false]])
    expect(wrapper.emitted('done')).toHaveLength(1)
  })

  it('counts the selected images on the submit button, every open image stays all', async () => {
    const wrapper = await mountDialog()
    /**
     * Returns the label of the submit button.
     * @returns {string | undefined} - Label, undefined without the button
     */
    const submitText = (): string | undefined =>
      [...document.querySelectorAll('button[type="submit"], button')]
        .map((button) => button.textContent?.trim())
        .find((text) => text?.startsWith('Decide'))

    expect(submitText()).toBe('Decide 2')

    await wrapper.setProps({ targets: [{ vulnId: 'CVE-2025-1000', imageRefs: 'all-open' }] })
    expect(submitText()).toBe('Decide all')
  })
  it('shows the progress in findings for several CVEs and stops without done', async () => {
    const run = holdDecide()
    const wrapper = await mountDialog({ status: 'accepted', targets: TWO_CVES })

    await submitReason()
    run.options().onProgress?.(2, 3)
    await flushPromises()

    const dialog = document.querySelector('[role="dialog"]')!
    const stop = [...dialog.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Stop',
    )!

    expect(dialog.querySelector('h2')?.textContent).toBe('Deciding 3 findings')
    expect(dialog.querySelector('[role="status"]')?.textContent?.trim()).toBe(
      'Deciding 2 of 3 findings…',
    )
    expect(dialog.querySelector<HTMLElement>('form')?.style.display).toBe('none')
    expect(document.activeElement).toBe(stop)

    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    )
    await flushPromises()
    expect(wrapper.emitted('update:open')).toBeUndefined()

    stop.click()
    expect(run.options().shouldStop?.()).toBe(true)

    run.finish({ created: [], skipped: [], stopped: true })
    await flushPromises()

    expect(wrapper.emitted('update:open')).toEqual([[false]])
    expect(wrapper.emitted('done')).toBeUndefined()
  })

  it('shows the form again with its values and focuses the reason after a failure', async () => {
    const run = holdDecide()

    await mountDialog({ status: 'accepted', targets: TWO_CVES })
    const reason = await submitReason()

    run.fail(new Error('offline'))
    await flushPromises()

    expect(document.querySelector('[role="status"]')).toBeNull()
    expect(document.querySelector<HTMLElement>('form')?.style.display).toBe('')
    expect(reason.value).toBe('Not reachable')
    expect(document.activeElement).toBe(reason)
  })

  it('keeps the form for a single CVE, which is one request', async () => {
    holdDecide()

    await mountDialog({ status: 'accepted' })
    await submitReason()

    expect(document.querySelector('[role="status"]')).toBeNull()
    expect(document.querySelector('[role="dialog"] h2')?.textContent).toBe('Bulk decide')
  })
})
