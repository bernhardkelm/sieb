import type { VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { mountToaster, settleToasts, toastViewport } from '@/__tests__/mountToaster'
import { notifyNotice, toast } from '@/toast/toastManager'

const BAR_HEIGHT = 56

let wrapper: VueWrapper

/**
 * Stubs the layout jsdom lacks.
 * @param {HTMLElement} element - Element
 * @param {number} height - Height in px, the element ends at the bottom of the window
 * @returns {void}
 */
const layOut = (element: HTMLElement, height: number): void => {
  element.getBoundingClientRect = () =>
    DOMRect.fromRect({ x: 100, y: window.innerHeight - height, width: 400, height })
}

/**
 * Adds an action bar of the side panel.
 * @returns {HTMLElement} - Bar
 */
const addBar = (): HTMLElement => {
  const bar = document.createElement('div')

  bar.setAttribute('data-panel-actions', '')
  layOut(bar, BAR_HEIGHT)
  document.body.append(bar)
  return bar
}

/**
 * Lets one frame pass and returns the lift of the toasts.
 * @returns {Promise<string>} - Value of the custom property
 */
const nextLift = async (): Promise<string> => {
  await vi.advanceTimersByTimeAsync(20)
  await settleToasts()
  return toastViewport().style.getPropertyValue('--toast-lift')
}

beforeEach(async () => {
  vi.useFakeTimers()
  wrapper = mountToaster()
  await settleToasts()
  layOut(toastViewport(), 80)
})

afterEach(async () => {
  toast.close()
  await settleToasts()
  wrapper.unmount()
  document.body.innerHTML = ''
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('AppToaster above the action bars', () => {
  it('rises while a bar lies beneath the toasts and drops once it is gone', async () => {
    const bar = addBar()

    notifyNotice('Notice')
    await settleToasts()
    expect(await nextLift()).toBe('56px')

    bar.remove()
    expect(await nextLift()).toBe('0px')

    addBar()
    expect(await nextLift()).toBe('56px')
  })

  it('keeps no lift and no frame loop after the last toast', async () => {
    addBar()
    notifyNotice('Notice')
    await settleToasts()
    await nextLift()
    toast.close()
    await settleToasts()

    expect(toastViewport().style.getPropertyValue('--toast-lift')).toBe('0px')

    const requestFrame = vi.spyOn(window, 'requestAnimationFrame')

    expect(await nextLift()).toBe('0px')
    expect(requestFrame).not.toHaveBeenCalled()
  })
})
