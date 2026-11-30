import type { VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  mountToaster,
  settleToasts as settle,
  toastBar as bar,
  toastElements,
  toastTitles,
  toastViewport as viewport,
} from '@/__tests__/mountToaster'
import { notifyError, notifyNotice, toast } from '@/toast/toastManager'

let wrapper: VueWrapper
let hidden = false

/**
 * Hides or shows the tab.
 * @param {boolean} value - Whether the tab is hidden
 * @returns {Promise<void>} - Resolves once rendered
 */
const setHidden = async (value: boolean): Promise<void> => {
  hidden = value
  document.dispatchEvent(new Event('visibilitychange'))
  await settle()
}

/**
 * Expects the only toast to close exactly after a time.
 * @param {string} title - Toast title
 * @param {number} remaining - Time in ms
 * @returns {Promise<void>} - Resolves once checked
 */
const expectClosesAfter = async (title: string, remaining: number): Promise<void> => {
  await vi.advanceTimersByTimeAsync(remaining - 100)
  expect(toastTitles()).toEqual([title])
  await vi.advanceTimersByTimeAsync(100)
  expect(toastTitles()).toEqual([])
}

beforeEach(async () => {
  vi.useFakeTimers()
  hidden = false
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden)
  wrapper = mountToaster()
  await settle()
})

afterEach(async () => {
  hidden = false
  toast.close()
  await settle()
  wrapper.unmount()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('AppToaster in a hidden tab', () => {
  it('holds a toast that arrives while hidden and counts its full time after the return', async () => {
    await setHidden(true)
    notifyError('Failed', new Error('broken'))
    await settle()
    expect(bar().style.animationPlayState).toBe('paused')

    await vi.advanceTimersByTimeAsync(60_000)
    expect(toastTitles()).toEqual(['Failed'])

    await setHidden(false)
    expect(bar().style.animationPlayState).toBe('running')
    expect(bar().style.animationDelay).toBe('0ms')
    await expectClosesAfter('Failed', 8000)
  })

  it('starts hidden when the page was opened in the background', async () => {
    wrapper.unmount()
    hidden = true
    wrapper = mountToaster()
    await settle()
    notifyNotice('Notice')
    await settle()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(toastTitles()).toEqual(['Notice'])

    await setHidden(false)
    await expectClosesAfter('Notice', 4000)
  })

  it('pauses a toast on screen without a window blur and resumes with its remaining time', async () => {
    notifyNotice('Notice')
    await settle()
    await vi.advanceTimersByTimeAsync(1000)
    await setHidden(true)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(bar().style.animationDelay).toBe('-1000ms')

    await setHidden(false)
    await expectClosesAfter('Notice', 3000)
  })

  it.each(['visible first', 'focus first'])(
    'counts the paused time once when blur and focus come along, %s',
    async (order) => {
      notifyNotice('Notice')
      await settle()
      await vi.advanceTimersByTimeAsync(1000)
      window.dispatchEvent(new Event('blur'))
      await setHidden(true)
      await vi.advanceTimersByTimeAsync(60_000)

      if (order === 'focus first') {
        window.dispatchEvent(new Event('focus'))
        await settle()
        await vi.advanceTimersByTimeAsync(10_000)
      }

      await setHidden(false)
      window.dispatchEvent(new Event('focus'))
      await settle()
      expect(bar().style.animationDelay).toBe('-1000ms')
      await expectClosesAfter('Notice', 3000)
    },
  )

  it('refuses every resume while hidden', async () => {
    notifyNotice('Notice')
    await settle()
    await setHidden(true)

    for (let round = 0; round < 3; round += 1) {
      window.dispatchEvent(new Event('focus'))
      viewport().dispatchEvent(new Event('pointerleave'))
      await settle()
      await vi.advanceTimersByTimeAsync(10_000)
      expect(toastTitles()).toEqual(['Notice'])
    }

    await setHidden(false)
    await expectClosesAfter('Notice', 4000)
  })

  it('stays held after the last toast was closed while hidden', async () => {
    await setHidden(true)
    notifyNotice('One')
    await settle()
    toast.close()
    await settle()
    notifyNotice('Two')
    await settle()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(toastTitles()).toEqual(['Two'])

    await setHidden(false)
    await expectClosesAfter('Two', 4000)
  })

  it('keeps to the cap while hidden', async () => {
    await setHidden(true)

    for (const title of ['one', 'two', 'three', 'four', 'five']) {
      notifyNotice(title)
      await settle()
    }

    expect(toastTitles()).toEqual(['three', 'four', 'five'])
    await setHidden(false)
    await vi.advanceTimersByTimeAsync(4000)
    expect(toastTitles()).toEqual([])
  })

  it('stays paused on the return while the pointer is over the toasts', async () => {
    notifyNotice('Notice')
    await settle()
    viewport().dispatchEvent(new Event('pointermove'))
    await setHidden(true)
    await setHidden(false)
    window.dispatchEvent(new Event('focus'))
    await settle()
    expect(bar().style.animationPlayState).toBe('paused')

    await vi.advanceTimersByTimeAsync(60_000)
    viewport().dispatchEvent(new Event('pointerleave'))
    await settle()
    await expectClosesAfter('Notice', 4000)
  })

  it('stays paused on the return while the focus is inside', async () => {
    notifyNotice('Notice')
    await settle()
    toastElements()[0]!.focus()
    await setHidden(true)
    await setHidden(false)
    expect(bar().style.animationPlayState).toBe('paused')

    await vi.advanceTimersByTimeAsync(60_000)
    toastElements()[0]!.blur()
    await settle()
    await expectClosesAfter('Notice', 4000)
  })

  it('does not stay paused by a focus on the empty toast list', async () => {
    viewport().focus()
    await setHidden(true)
    await setHidden(false)
    viewport().blur()
    notifyNotice('Notice')
    await settle()
    expect(bar().style.animationPlayState).toBe('running')
    await expectClosesAfter('Notice', 4000)
  })

  it('counts down a toast that arrives in a visible window without focus', async () => {
    window.dispatchEvent(new Event('blur'))
    notifyNotice('Notice')
    await settle()
    expect(bar().style.animationPlayState).toBe('running')
    await expectClosesAfter('Notice', 4000)
  })
})
