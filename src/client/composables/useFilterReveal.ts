import { nextTick, type Ref } from 'vue'

/** Elements the page keeps in place or brings into view, null while not rendered */
export interface RevealTargets {
  list: () => HTMLElement | null
  heading: () => HTMLElement | null
  charts: () => HTMLElement | null
}

type Change = () => Promise<boolean>

export interface FilterReveal {
  fromChart: (change: Change) => Promise<void>
  fromChip: (change: Change) => Promise<void>
}

/**
 * Runs a change and offers to scroll an element back to where it was in the viewport.
 * @param {() => HTMLElement | null} target - Element
 * @param {Change} change - Change of the filter
 * @returns {Promise<{ set: boolean; restore: () => void }>} - Result and the scroll correction
 */
const keepInPlace = async (
  target: () => HTMLElement | null,
  change: Change,
): Promise<{ set: boolean; restore: () => void }> => {
  const before = target()?.getBoundingClientRect().top ?? 0
  const set = await change()

  await nextTick()

  /**
   * Scrolls by the distance the element moved.
   * @returns {void}
   */
  const restore = (): void => {
    const after = target()?.getBoundingClientRect().top ?? before

    window.scrollBy({ top: after - before, behavior: 'instant' })
  }

  return { set, restore }
}

/**
 * Connects the charts with the list below 900 px, where the list is above them: picking a mark
 * brings the list into view and moves focus to its heading, clearing one keeps the page in place.
 * @param {Readonly<Ref<boolean>>} narrow - Whether the list is above the charts
 * @param {RevealTargets} targets - Elements
 * @returns {FilterReveal} - Wrappers for changes from a chart and from a chip
 */
export const useFilterReveal = (
  narrow: Readonly<Ref<boolean>>,
  targets: RevealTargets,
): FilterReveal => {
  /**
   * Runs a change a chart mark asked for.
   * @param {Change} change - Change of the filter
   * @returns {Promise<void>}
   */
  const fromChart = async (change: Change): Promise<void> => {
    if (!narrow.value) {
      await change()

      return
    }

    const { set, restore } = await keepInPlace(targets.charts, change)

    restore()

    if (set) {
      const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches

      targets.heading()?.focus({ preventScroll: true })
      targets.list()?.scrollIntoView({ block: 'start', behavior: calm ? 'instant' : 'smooth' })
    }
  }

  /**
   * Runs a change a filter chip asked for; the chip disappears, so focus moves to the heading.
   * @param {Change} change - Change of the filter
   * @returns {Promise<void>}
   */
  const fromChip = async (change: Change): Promise<void> => {
    const { restore } = await keepInPlace(targets.heading, change)

    targets.heading()?.focus({ preventScroll: true })

    if (narrow.value) {
      restore()
    }
  }

  return { fromChart, fromChip }
}
