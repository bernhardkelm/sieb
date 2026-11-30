import type { VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

import { mountToaster, toastTitles } from '@/__tests__/mountToaster'
import {
  notifyError,
  notifyNotice,
  notifySessionExpired,
  notifySuccess,
  notifyWithAction,
  toast,
} from '@/toast/toastManager'

const ACTION = { label: 'Review', altText: 'Review it', onClick: () => {} }

let wrapper: VueWrapper

/**
 * Shows neutral toasts and waits until they are on screen.
 * @param {string[]} titles - Titles, oldest first
 * @returns {Promise<void>} - Resolves once rendered
 */
const showNotices = async (...titles: string[]): Promise<void> => {
  titles.forEach((title) => {
    notifyNotice(title)
  })
  await nextTick()
  await nextTick()
}

beforeEach(async () => {
  vi.useFakeTimers()
  wrapper = mountToaster()
  await nextTick()
})

afterEach(async () => {
  toast.close()
  await nextTick()
  wrapper.unmount()
  vi.useRealTimers()
})

describe('toast cap', () => {
  it('removes the oldest toast for a fourth one', async () => {
    await showNotices('one', 'two', 'three')
    expect(toastTitles()).toEqual(['one', 'two', 'three'])

    await showNotices('four')
    expect(toastTitles()).toEqual(['two', 'three', 'four'])
  })

  it('keeps three of a burst that arrives at once', async () => {
    await showNotices('one', 'two', 'three', 'four', 'five')
    expect(toastTitles()).toEqual(['three', 'four', 'five'])
  })

  it('replaces a toast by id without counting it twice or removing another', async () => {
    notifyWithAction('same', 'first', 'text', ACTION)
    await showNotices('two', 'three')

    notifyWithAction('same', 'second', 'text', ACTION)
    await showNotices()
    expect(toastTitles()).toEqual(['second', 'two', 'three'])

    await showNotices('four')
    expect(toastTitles()).toEqual(['two', 'three', 'four'])
  })

  it('counts a toast that was closed no longer', async () => {
    await showNotices('one', 'two', 'three')
    document.querySelector<HTMLElement>('.toast .close')?.click()
    await showNotices('four')
    expect(toastTitles()).toEqual(['two', 'three', 'four'])

    await vi.advanceTimersByTimeAsync(4000)
    expect(toastTitles()).toEqual([])

    await showNotices('five', 'six', 'seven')
    expect(toastTitles()).toEqual(['five', 'six', 'seven'])
  })

  it('never drops the session-expired toast, which counts as one of the three', async () => {
    notifySessionExpired(() => {})
    await showNotices('one', 'two')
    expect(toastTitles()).toEqual(['Session expired', 'one', 'two'])

    await showNotices('three')
    expect(toastTitles()).toEqual(['Session expired', 'two', 'three'])

    await showNotices('four', 'five')
    expect(toastTitles()).toEqual(['Session expired', 'four', 'five'])
  })

  it('removes the oldest toast for the session-expired one, once when it repeats', async () => {
    await showNotices('one', 'two', 'three')
    notifySessionExpired(() => {})
    notifySessionExpired(() => {})
    await showNotices()
    expect(toastTitles()).toEqual(['two', 'three', 'Session expired'])
  })
})

describe('toast durations', () => {
  it.each<[string, () => void, number]>([
    ['success', () => notifySuccess('kind'), 4000],
    ['neutral', () => notifyNotice('kind'), 4000],
    ['error', () => notifyError('kind', new Error('broken')), 8000],
    ['neutral with an action', () => notifyWithAction('id', 'kind', 'text', ACTION), 8000],
  ])('closes a %s toast after its time', async (_kind, show, duration) => {
    show()
    await showNotices()

    await vi.advanceTimersByTimeAsync(duration - 100)
    expect(toastTitles()).toEqual(['kind'])

    await vi.advanceTimersByTimeAsync(100)
    expect(toastTitles()).toEqual([])
  })

  it('keeps the session-expired toast, also after a pause', async () => {
    notifySessionExpired(() => {})
    await showNotices()
    window.dispatchEvent(new Event('blur'))
    await vi.advanceTimersByTimeAsync(1000)
    window.dispatchEvent(new Event('focus'))

    await vi.advanceTimersByTimeAsync(60_000)
    expect(toastTitles()).toEqual(['Session expired'])
  })

  it('restarts the time of a replaced toast', async () => {
    notifyWithAction('same', 'first', 'text', ACTION)
    await showNotices()
    await vi.advanceTimersByTimeAsync(6000)
    notifyWithAction('same', 'second', 'text', ACTION)
    await showNotices()

    await vi.advanceTimersByTimeAsync(7900)
    expect(toastTitles()).toEqual(['second'])

    await vi.advanceTimersByTimeAsync(100)
    expect(toastTitles()).toEqual([])
  })
})
