import { onMounted, watch, type Ref } from 'vue'

/**
 * Keeps the pressed item of a row that scrolls sideways inside the visible part of the row. Moves
 * only the row itself, unlike scrollIntoView, which would scroll its ancestors too.
 * @param {Ref<HTMLElement | null>} row - Scrolling row
 * @param {() => unknown} selected - Selected value
 * @returns {void}
 */
export const useSelectedInView = (row: Ref<HTMLElement | null>, selected: () => unknown): void => {
  /**
   * Scrolls the row as far as needed to show the pressed item.
   * @returns {void}
   */
  const reveal = (): void => {
    const element = row.value
    const item = element?.querySelector('[aria-pressed="true"], [data-state="on"]')

    if (!element || !item) {
      return
    }

    const bounds = element.getBoundingClientRect()
    const target = item.getBoundingClientRect()

    if (target.right > bounds.right) {
      element.scrollLeft += target.right - bounds.right
    } else if (target.left < bounds.left) {
      element.scrollLeft -= bounds.left - target.left
    }
  }

  onMounted(reveal)
  watch(selected, reveal, { flush: 'post' })
}
