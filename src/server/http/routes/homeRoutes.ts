import { Hono } from 'hono'

import type { HomeResponse } from '#core/homeApiTypes.ts'
import { readHomeActions } from '#server/db/readHomeActions.ts'
import type { AppEnv } from '#server/http/AppEnv.ts'
import type { RouteDeps } from '#server/http/RouteDeps.ts'

/**
 * Creates the Home routes: GET / answers the patch actions of the planned fixes of open findings.
 * @param {Pick<RouteDeps, 'db' | 'clock'>} deps - Database and clock
 * @returns {Hono<AppEnv>} - Routes, mounted at /api/home
 */
export const createHomeRoutes = ({ db, clock }: Pick<RouteDeps, 'db' | 'clock'>): Hono<AppEnv> => {
  const routes = new Hono<AppEnv>()

  routes.get('/', (c) => c.json<HomeResponse>({ actions: readHomeActions(db, clock()) }))

  return routes
}
