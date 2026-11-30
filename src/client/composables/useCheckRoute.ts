import { useRoute, type RouteLocationRaw } from 'vue-router'

import { withQueryParam } from '@/router/queryParam'
import { CHECK_PARAM, FINDING_QUERY, ROUTE_NAMES } from '@/router/routeNames'

const CHECK_ROUTES: readonly unknown[] = [ROUTE_NAMES.CHECKS, ROUTE_NAMES.CHECK]

/**
 * Returns whether a route belongs to the Checks page.
 * @param {unknown} routeName - Name of the route
 * @returns {boolean} - True for the page and its check panel
 */
export const isCheckRoute = (routeName: unknown): boolean => CHECK_ROUTES.includes(routeName)

/**
 * Builds the location of the detail view of a check. On the Checks page it keeps the filters and
 * the sort and closes the finding panel.
 * @returns {(id: number) => RouteLocationRaw} - Location of a check id
 */
export const useCheckRoute = (): ((id: number) => RouteLocationRaw) => {
  const route = useRoute()

  return (id) => ({
    name: ROUTE_NAMES.CHECK,
    params: { [CHECK_PARAM]: String(id) },
    query: isCheckRoute(route.name) ? withQueryParam(route.query, FINDING_QUERY, null) : {},
  })
}
