import { createToastManager, type ToastAddOptions } from 'reka-ui'

import { errorMessage } from '@/api/apiRequest'
import { MAX_TOASTS, TOAST_DURATIONS } from '@/toast/toastLimits'

export const toast = createToastManager()

interface OpenToast {
  id: string
  /** Never dropped by the cap */
  persistent: boolean
}

/** Open toasts, oldest first */
let openToasts: OpenToast[] = []

/**
 * Takes a toast off the list of open toasts.
 * @param {string} id - Toast id
 * @returns {void}
 */
const forget = (id: string): void => {
  openToasts = openToasts.filter((open) => open.id !== id)
}

/**
 * Closes the oldest toasts that may be dropped until one more fits under the cap.
 * @returns {void}
 */
const makeRoom = (): void => {
  while (openToasts.length >= MAX_TOASTS) {
    const oldest = openToasts.find((open) => !open.persistent)

    if (oldest === undefined) {
      return
    }

    // forgotten here too, onClose stays silent until the provider has mounted
    forget(oldest.id)
    toast.close(oldest.id)
  }
}

/**
 * Shows a toast within the cap. An open toast with the same id is replaced in its place.
 * @param {ToastAddOptions & { duration: number }} options - Toast with its time on screen
 * @returns {void}
 */
const show = (options: ToastAddOptions & { duration: number }): void => {
  const replaces = openToasts.some((open) => open.id === options.id)

  if (!replaces) {
    makeRoom()
  }

  const id = toast.add({
    ...options,
    type: 'foreground',
    onClose: () => {
      forget(id)
    },
  })

  if (!replaces) {
    openToasts.push({ id, persistent: options.duration === TOAST_DURATIONS.NEVER })
  }
}

/**
 * Shows a success toast.
 * @param {string} title - Short message
 * @param {string} description - Optional detail
 * @returns {void}
 */
export const notifySuccess = (title: string, description?: string): void => {
  show({ title, description, status: 'success', duration: TOAST_DURATIONS.SUCCESS })
}

/**
 * Shows an error toast.
 * @param {string} title - Short message
 * @param {unknown} error - Thrown value, described below the title
 * @returns {void}
 */
export const notifyError = (title: string, error: unknown): void => {
  show({
    title,
    description: errorMessage(error),
    status: 'error',
    duration: TOAST_DURATIONS.ERROR,
  })
}

/**
 * Shows a toast that tells a write failed because the session ended. It stays until
 * dismissed and the cap never drops it.
 * @param {() => void} onLogin - Starts the login
 * @returns {void}
 */
export const notifySessionExpired = (onLogin: () => void): void => {
  show({
    id: 'session-expired',
    title: 'Session expired',
    description: 'Log in again to save. Your draft stays open.',
    status: 'error',
    duration: TOAST_DURATIONS.NEVER,
    actionProps: { label: 'Log in', altText: 'Log in again', onClick: onLogin },
  })
}

export interface ToastActionChoice {
  /** Button text */
  label: string
  /** Name of the action for screen readers, which announce the toast without its button */
  altText: string
  onClick: () => void
}

/**
 * Shows a neutral toast with one action button, such as a fallback for a step sieb cannot check.
 * A later toast with the same id replaces it instead of stacking.
 * @param {string} id - Toast id
 * @param {string} title - Short message
 * @param {string} description - Detail
 * @param {ToastActionChoice} action - Button and its handler
 * @returns {void}
 */
export const notifyWithAction = (
  id: string,
  title: string,
  description: string,
  action: ToastActionChoice,
): void => {
  show({ id, title, description, duration: TOAST_DURATIONS.ACTION, actionProps: action })
}

/**
 * Shows a neutral toast, such as an action that ran but changed nothing.
 * @param {string} title - Short message
 * @param {string} description - Optional detail
 * @returns {void}
 */
export const notifyNotice = (title: string, description?: string): void => {
  show({ title, description, duration: TOAST_DURATIONS.NOTICE })
}
