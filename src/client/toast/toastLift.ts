/** Bars with buttons the toasts stay clear of: those stuck to the window and to the side panel */
export const TOAST_CLEARED_BARS = '[data-sticky-edge="bottom"], [data-panel-actions]'

export interface ToastArea {
  /** Left edge in px */
  left: number
  /** Right edge in px */
  right: number
  /** Height of the stack in px */
  height: number
}

/**
 * Returns how far the toasts move up from the bottom of the window so no bar lies beneath them.
 * Bars beside, above or below the toasts do not count.
 * @param {ToastArea} area - Horizontal span and height of the toasts
 * @param {readonly DOMRect[]} bars - Rects of the bars, empty ones are hidden
 * @param {number} windowHeight - Height of the window in px
 * @returns {number} - Distance in px, 0 without a bar in the way
 */
export const toastLift = (
  area: ToastArea,
  bars: readonly DOMRect[],
  windowHeight: number,
): number => {
  let floor = windowHeight

  for (const bar of [...bars].sort((a, b) => b.bottom - a.bottom)) {
    const beside = bar.right <= area.left || bar.left >= area.right

    if (!beside && bar.height > 0 && bar.top < floor && bar.bottom > floor - area.height) {
      floor = bar.top
    }
  }

  return Math.ceil(windowHeight - floor)
}
