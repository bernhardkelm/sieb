import { Hono } from 'hono'

import type { ErrorBody } from '#core/errorApiTypes.ts'
import type { CheckDetail, CheckHistoryResponse, ChecksResponse } from '#core/check.ts'
import type { CheckCreateResponse } from '#core/checkQueueing.ts'
import { isTimeZone } from '#core/checkUsage/localDays.ts'
import type { CheckUsageOverview } from '#core/checkUsage/overview.ts'
import { validateCheckCreate } from '#core/checkValidation.ts'
import type { CheckContext } from '#server/checks/checkContext.ts'
import { DISABLED_CHECKS, readChecks, readDetail } from '#server/checks/readChecks.ts'
import { readUsage } from '#server/checks/readUsage.ts'
import {
  cancelForUser,
  probeBeforeQueue,
  queueForUser,
  resumeForUser,
} from '#server/checks/userCommands.ts'
import { parseHistoryCursor } from '#server/db/checkHistoryCursor.ts'
import { readCheckHistory } from '#server/db/checkViews.ts'
import type { AppEnv } from '#server/http/AppEnv.ts'
import { requireActor } from '#server/http/identity.ts'
import { noStore } from '#server/http/noStore.ts'
import { parseId } from '#server/http/pathParams.ts'
import { readValidBody } from '#server/http/requestBody.ts'
import { notFound, validationFailed } from '#server/http/responses.ts'

/**
 * Creates the Auto-check routes of the UI: GET / answers the running checks, the queue and the
 * newest ended checks, GET /history pages through all ended checks, GET /usage answers the usage
 * overview with calendar days of ?timeZone=, GET /:id answers everything stored about one check,
 * POST / probes the own images without a fresh pull probe, then queues checks of findings (force
 * also those an open proposal covers), POST /resume ends the pause after a Claude limit, DELETE /:id
 * cancels a queued or running check. Writes need the acting user, like every /api write.
 * @param {CheckContext} context - Check context shared with the worker listener
 * @returns {Hono<AppEnv>} - Routes, mounted at /api/checks
 */
export const createCheckRoutes = (context: CheckContext): Hono<AppEnv> => {
  const routes = new Hono<AppEnv>()

  routes.use('*', noStore())

  routes.get('/', (c) => c.json<ChecksResponse>(readChecks(context)))

  routes.get('/history', (c) => {
    const raw = c.req.query('before')
    const before = raw === undefined ? null : parseHistoryCursor(raw)

    if (raw !== undefined && before === null) {
      return validationFailed(c, [{ field: 'before', code: 'invalid' }])
    }

    return c.json<CheckHistoryResponse>(readCheckHistory(context.db, before))
  })

  routes.get('/usage', (c) => {
    const timeZone = c.req.query('timeZone') ?? 'UTC'

    return isTimeZone(timeZone)
      ? c.json<CheckUsageOverview>(readUsage(context, timeZone))
      : validationFailed(c, [{ field: 'timeZone', code: 'invalid' }])
  })

  routes.get('/:id', (c) => {
    const id = parseId(c.req.param('id'))
    const detail = id === null ? null : readDetail(context, id)

    return detail === null ? notFound(c) : c.json<CheckDetail>(detail)
  })

  routes.post('/', async (c) => {
    const input = await readValidBody(c, validateCheckCreate)

    if (!input.ok) {
      return input.response
    }

    const { findingIds, force = false } = input.value

    await probeBeforeQueue(context, findingIds)

    return c.json<CheckCreateResponse>(queueForUser(context, requireActor(c), findingIds, force))
  })

  routes.post('/resume', (c) => {
    resumeForUser(context, requireActor(c))
    return c.body(null, 204)
  })

  routes.delete('/:id', (c) => {
    const id = parseId(c.req.param('id'))
    const result = id === null ? 'not_found' : cancelForUser(context, requireActor(c), id)

    if (result === 'not_found') {
      return notFound(c)
    }

    if (result === 'finished') {
      return c.json<ErrorBody>({ error: 'check_finished' }, 409)
    }

    return c.body(null, 204)
  })

  return routes
}

/**
 * Creates the stand-in of the check routes while SIEB_CHECKS_ENABLED is off: GET / answers an
 * empty overview with enabled false, every other request 404 checks_disabled.
 * @returns {Hono<AppEnv>} - Routes, mounted at /api/checks
 */
export const createChecksDisabledRoutes = (): Hono<AppEnv> => {
  const routes = new Hono<AppEnv>()

  routes.get('/', (c) => c.json<ChecksResponse>(DISABLED_CHECKS))
  routes.all('*', (c) => c.json<ErrorBody>({ error: 'checks_disabled' }, 404))

  return routes
}
