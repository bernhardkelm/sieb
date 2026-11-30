import { mount, type VueWrapper } from '@vue/test-utils'
import { ToastProvider } from 'reka-ui'
import { h, nextTick } from 'vue'

import AppToaster from '@/components/common/AppToaster.vue'
import { toast } from '@/toast/toastManager'

/**
 * Mounts the toaster with its provider on the app's toast manager.
 * @returns {VueWrapper} - Wrapper, attached to the document
 */
export const mountToaster = (): VueWrapper =>
  mount(ToastProvider, {
    props: { toastManager: toast },
    slots: { default: () => h(AppToaster) },
    attachTo: document.body,
  })

/**
 * Returns the toasts on screen in mount order.
 * @returns {HTMLElement[]} - Toast elements
 */
export const toastElements = (): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>('.toast'),
]

/**
 * Returns the titles of the toasts on screen, oldest first.
 * @returns {(string | undefined)[]} - Titles
 */
export const toastTitles = (): (string | undefined)[] =>
  toastElements().map((item) => item.querySelector('.title')?.textContent)

/**
 * Lets the toasts on screen and their effects render.
 * @returns {Promise<void>} - Resolves once rendered
 */
export const settleToasts = async (): Promise<void> => {
  await nextTick()
  await nextTick()
}

/**
 * Returns the countdown bar of a toast.
 * @param {number} index - Place on screen, oldest first
 * @returns {HTMLElement} - Bar
 */
export const toastBar = (index = 0): HTMLElement =>
  toastElements()[index]!.querySelector<HTMLElement>('.bar')!

/**
 * Returns the list that holds the toasts.
 * @returns {HTMLElement} - Viewport
 */
export const toastViewport = (): HTMLElement => document.querySelector<HTMLElement>('.viewport')!
