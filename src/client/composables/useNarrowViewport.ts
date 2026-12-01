import { onBeforeUnmount, readonly, ref, type Ref } from 'vue'

const NARROW_QUERY = '(max-width: 899px)' // same width as the bottom navigation

/**
 * Tells whether the viewport is too narrow for the sidebar.
 * @returns {Readonly<Ref<boolean>>} - True below 900 px
 */
export const useNarrowViewport = (): Readonly<Ref<boolean>> => {
  const query = window.matchMedia(NARROW_QUERY)
  const narrow = ref(query.matches)

  /**
   * Takes over a change of the viewport.
   * @returns {void}
   */
  const update = (): void => {
    narrow.value = query.matches
  }

  query.addEventListener('change', update)
  onBeforeUnmount(() => {
    query.removeEventListener('change', update)
  })

  return readonly(narrow)
}
