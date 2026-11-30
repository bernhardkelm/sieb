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
import {
  notifyError,
  notifyNotice,
  notifySessionExpired,
  notifySuccess,
  notifyWithAction,
  toast,
} from '@/toast/toastManager'

let wrapper: VueWrapper

/**
 * Moves the pointer over or off the toasts.
 * @param {'pointermove' | 'pointerleave'} type - Pointer event
 * @returns {Promise<void>} - Resolves once rendered
 */
const pointer = async (type: 'pointermove' | 'pointerleave'): Promise<void> => {
  viewport().dispatchEvent(new Event(type))
  await settle()
}

/**
 * Presses a button of a toast with the keyboard, whose click carries no pointer type.
 * @param {HTMLElement} button - Button
 * @returns {Promise<void>} - Resolves once rendered
 */
const pressKey = async (button: HTMLElement): Promise<void> => {
  const click = new MouseEvent('click', { bubbles: true })

  Object.defineProperty(click, 'pointerType', { value: '' })
  button.focus()
  button.dispatchEvent(click)
  await settle()
}

beforeEach(async () => {
  vi.useFakeTimers()
  wrapper = mountToaster()
  await settle()
})

afterEach(async () => {
  toast.close()
  await settle()
  wrapper.unmount()
  vi.useRealTimers()
})

describe('AppToaster', () => {
  it('counts down a bar hidden from assistive technology over the time of the toast', async () => {
    notifySuccess('Saved')
    notifyError('Failed', new Error('broken'))
    await settle()

    expect(toastElements().map((item) => item.className)).toEqual(['toast success', 'toast error'])
    expect(bar(0).parentElement?.getAttribute('aria-hidden')).toBe('true')
    expect(bar(0).classList).toContain('counting')
    expect(bar(0).style.animationDuration).toBe('4000ms')
    expect(bar(0).style.animationPlayState).toBe('running')
    expect(bar(1).style.animationDuration).toBe('8000ms')
  })

  it('shows a full, static bar for the session-expired toast', async () => {
    notifySessionExpired(() => {})
    await settle()

    expect(bar().classList).not.toContain('counting')
    expect(bar().getAttribute('style')).toBeNull()
  })

  it.each<[string, () => void, () => void]>([
    [
      'hover',
      () => viewport().dispatchEvent(new Event('pointermove')),
      () => viewport().dispatchEvent(new Event('pointerleave')),
    ],
    ['focus', () => viewport().focus(), () => viewport().blur()],
    [
      'window blur',
      () => window.dispatchEvent(new Event('blur')),
      () => window.dispatchEvent(new Event('focus')),
    ],
  ])('pauses bar and timer on %s and resumes both', async (_cause, pause, resume) => {
    notifyNotice('Notice')
    await settle()
    await vi.advanceTimersByTimeAsync(1000)
    pause()
    await settle()

    expect(bar().style.animationPlayState).toBe('paused')
    expect(bar().style.animationDelay).toBe('-1000ms')

    await vi.advanceTimersByTimeAsync(20_000)
    expect(toastTitles()).toEqual(['Notice'])

    resume()
    await settle()
    expect(bar().style.animationPlayState).toBe('running')
    expect(bar().style.animationDelay).toBe('-1000ms')

    await vi.advanceTimersByTimeAsync(2900)
    expect(toastTitles()).toEqual(['Notice'])
    await vi.advanceTimersByTimeAsync(100)
    expect(toastTitles()).toEqual([])
  })

  it('adds up the counted time over several pauses', async () => {
    notifyNotice('Notice')
    await settle()

    for (const total of [1000, 2000]) {
      await vi.advanceTimersByTimeAsync(1000)
      await pointer('pointermove')
      expect(bar().style.animationDelay).toBe(`-${total}ms`)
      await vi.advanceTimersByTimeAsync(500)
      await pointer('pointerleave')
    }

    await vi.advanceTimersByTimeAsync(2000)
    expect(toastTitles()).toEqual([])
  })

  it('starts the bar of a toast paused when it arrives while the others are paused', async () => {
    notifyNotice('One')
    await settle()
    await pointer('pointermove')
    notifyNotice('Two')
    await settle()

    expect(bar(1).style.animationPlayState).toBe('paused')
    expect(bar(1).style.animationDelay).toBe('0ms')

    await vi.advanceTimersByTimeAsync(20_000)
    await pointer('pointerleave')
    await vi.advanceTimersByTimeAsync(3900)
    expect(toastTitles()).toContain('Two')
    await vi.advanceTimersByTimeAsync(100)
    expect(toastTitles()).toEqual([])
  })

  it('restarts the bar of a replaced toast', async () => {
    const action = { label: 'Copy', altText: 'Copy it', onClick: () => {} }

    notifyWithAction('same', 'first', 'text', action)
    await settle()
    const before = bar()

    await vi.advanceTimersByTimeAsync(1000)
    await pointer('pointermove')
    await pointer('pointerleave')
    notifyWithAction('same', 'second', 'text', action)
    await settle()

    expect(bar()).not.toBe(before)
    expect(bar().style.animationDelay).toBe('0ms')
    expect(bar().style.animationPlayState).toBe('running')
  })

  it('counts down the next toast after the last one was closed under the pointer', async () => {
    notifyNotice('One')
    await settle()
    await pointer('pointermove')
    toastElements()[0]!.querySelector<HTMLElement>('.close')!.click()
    await settle()
    notifyNotice('Two')
    await settle()

    expect(bar().style.animationPlayState).toBe('running')
    await vi.advanceTimersByTimeAsync(4000)
    expect(toastTitles()).toEqual([])
  })

  it('keeps bars and timers in step after a toast is closed with the keyboard', async () => {
    notifyNotice('One')
    notifyNotice('Two')
    await settle()
    await vi.advanceTimersByTimeAsync(3000)
    await pressKey(toastElements()[0]!.querySelector<HTMLElement>('.close')!)

    expect(document.activeElement).toBe(viewport())
    expect(bar().style.animationPlayState).toBe('paused')

    await vi.advanceTimersByTimeAsync(5000)
    toastElements()[0]!.focus()
    viewport().focus()
    viewport().blur()
    await settle()

    expect(bar().style.animationDelay).toBe('-3000ms')
    await vi.advanceTimersByTimeAsync(900)
    expect(toastTitles()).toEqual(['Two'])
    await vi.advanceTimersByTimeAsync(100)
    expect(toastTitles()).toEqual([])
  })

  it('keeps the keyboard focus in the toasts when the cap drops the focused one', async () => {
    notifyNotice('One')
    notifyNotice('Two')
    notifyNotice('Three')
    await settle()
    toastElements()[0]!.focus()
    notifyNotice('Four')
    await settle()

    expect(toastTitles()).toEqual(['Two', 'Three', 'Four'])
    expect(document.activeElement).toBe(viewport())
    expect(bar().style.animationPlayState).toBe('paused')
  })
})
