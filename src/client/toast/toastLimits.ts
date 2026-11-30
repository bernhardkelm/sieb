/** Toasts on screen at most */
export const MAX_TOASTS = 3

/** Time in ms a toast stays on screen */
export const TOAST_DURATIONS = {
  SUCCESS: 4000,
  NOTICE: 4000,
  ACTION: 8000,
  ERROR: 8000,
  NEVER: Number.POSITIVE_INFINITY,
} as const
