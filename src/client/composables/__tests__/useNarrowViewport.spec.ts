import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'

import { useNarrowViewport } from '@/composables/useNarrowViewport'

const query = Object.assign(new EventTarget(), { matches: false })

const Probe = defineComponent({
  setup() {
    const narrow = useNarrowViewport()

    return () => h('p', String(narrow.value))
  },
})

/**
 * Changes whether the media query matches.
 * @param {boolean} matches - New state
 * @returns {Promise<void>} - Resolves once Vue rendered
 */
const change = async (matches: boolean): Promise<void> => {
  query.matches = matches
  query.dispatchEvent(new Event('change'))
  await nextTick()
}

describe('useNarrowViewport', () => {
  afterEach(() => {
    query.matches = false
    vi.unstubAllGlobals()
  })

  it('starts with the current width and follows it', async () => {
    const matchMedia = vi.fn<() => typeof query>(() => query)

    vi.stubGlobal('matchMedia', matchMedia)

    const wrapper = mount(Probe)

    expect(wrapper.text()).toBe('false')
    expect(matchMedia).toHaveBeenCalledWith('(max-width: 899px)')

    await change(true)
    expect(wrapper.text()).toBe('true')

    wrapper.unmount()
  })

  it('stops listening once unmounted', () => {
    const remove = vi.spyOn(query, 'removeEventListener')

    vi.stubGlobal('matchMedia', () => query)
    mount(Probe).unmount()

    expect(remove).toHaveBeenCalledWith('change', expect.any(Function))
  })
})
