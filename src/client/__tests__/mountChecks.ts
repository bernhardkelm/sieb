import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { TooltipProvider } from 'reka-ui'
import { defineComponent, h } from 'vue'
import { createMemoryHistory, createRouter, RouterView, type Router } from 'vue-router'

import { routes } from '@/router/routes'
// loads the lazy routes up front, so a navigation settles within one flush
import '@/components/checks/CheckPanel.vue'
import '@/views/ChecksView.vue'

export interface ChecksMount {
  wrapper: VueWrapper
  router: Router
}

/**
 * Mounts the app routes on a memory router with a fresh Pinia and opens a path of the Checks page,
 * so the check panel renders as the child route it is.
 * @param {string} path - Starting path
 * @returns {Promise<ChecksMount>} - Wrapper and router, once the first requests settled
 */
export const mountChecks = async (path = '/checks'): Promise<ChecksMount> => {
  const pinia = createPinia()
  const router = createRouter({ history: createMemoryHistory(), routes })

  setActivePinia(pinia)
  await router.push(path)
  await router.isReady()

  const host = defineComponent({
    setup: () => () => h(TooltipProvider, null, { default: () => h(RouterView) }),
  })
  const wrapper = mount(host, { global: { plugins: [pinia, router] }, attachTo: document.body })

  await flushPromises()
  return { wrapper, router }
}
