import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'

import { useSelectedInView } from '@/composables/useSelectedInView'

const ITEM_WIDTH = 40
const ROW_WIDTH = 100
const VALUES = ['24h', '7d', '30d', '90d']

/**
 * Mounts a row of four 40 px items in a 100 px wide viewport.
 * @param {string} initial - Selected value
 * @returns {{ row: HTMLElement; select: (value: string) => Promise<void> }} - Row and a selector
 */
const mountRow = (initial: string) => {
  const selected = ref(initial)
  const Row = defineComponent(() => {
    const row = ref<HTMLElement | null>(null)

    useSelectedInView(row, () => selected.value)

    return () =>
      h(
        'div',
        { ref: row },
        VALUES.map((value) =>
          h('button', { 'data-state': value === selected.value ? 'on' : 'off' }),
        ),
      )
  })

  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this.tagName !== 'BUTTON') {
      return new DOMRect(0, 0, ROW_WIDTH, 20)
    }

    const row = this.parentElement!
    const index = [...row.children].indexOf(this)

    return new DOMRect(index * ITEM_WIDTH - row.scrollLeft, 0, ITEM_WIDTH, 20)
  })

  const wrapper = mount(Row)

  return {
    row: wrapper.element as HTMLElement,
    select: async (value: string): Promise<void> => {
      selected.value = value
      await nextTick()
    },
  }
}

describe('useSelectedInView', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('scrolls to a selected item past the end on mount', () => {
    expect(mountRow('90d').row.scrollLeft).toBe(60)
  })

  it('leaves the row alone while the selected item shows', () => {
    expect(mountRow('7d').row.scrollLeft).toBe(0)
  })

  it('follows the selection in both directions', async () => {
    const { row, select } = mountRow('24h')

    await select('30d')
    expect(row.scrollLeft).toBe(20)

    await select('24h')
    expect(row.scrollLeft).toBe(0)
  })
})
