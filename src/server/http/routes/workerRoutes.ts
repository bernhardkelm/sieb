import type { Context } from 'hono'
import { Hono } from 'hono'

import type { ErrorBody } from '#core/errorApiTypes.ts'
import type { WorkerClaim } from '#core/workerProtocol.ts'
import { validateHeartbeat, validateWorkerResult } from '#core/checkValidation.ts'
import type { CheckContext } from '#server/checks/checkContext.ts'
import { recordResult } from '#server/checks/recordResult.ts'
import { claimForWorker, pausedSeconds, recordHeartbeat } from '#server/checks/workerCommands.ts'
import type { WorkerUpdate } from '#server/checks/workerCommands.ts'
import type { AppEnv } from '#server/http/AppEnv.ts'
import { parseId } from '#server/http/pathParams.ts'
import { readValidBody } from '#server/http/requestBody.ts'
import { notFound } from '#server/http/responses.ts'

/**
 * Answers a heartbeat or result update: 204, 404 for an unknown check, 409 once that run is over.
 * @param {Context<AppEnv>} c - Request context
 * @param {WorkerUpdate} update - Outcome of the update
 * @returns {Response} - Response
 */
const updateAnswer = (c: Context<AppEnv>, update: WorkerUpdate): Response => {
  if (update === 'not_found') {
    return notFound(c)
  }

  if (update === 'not_running') {
    return c.json<ErrorBody>({ error: 'check_not_running' }, 409)
  }

  return c.body(null, 204)
}

/**
 * Creates the worker routes behind the worker secret: POST /claim hands out the next check or
 * answers 204, with Retry-After while a Claude limit pauses the claims, POST /checks/:id/heartbeat
 * keeps a running check alive, POST /checks/:id/result ends its run. Heartbeats and results of an
 * ended check or of an earlier attempt answer 409, which tells the worker to stop.
 * @param {CheckContext} context - Check context shared with the client routes
 * @returns {Hono<AppEnv>} - Routes, mounted at /worker
 */
export const createWorkerRoutes = (context: CheckContext): Hono<AppEnv> => {
  const routes = new Hono<AppEnv>()

  routes.post('/claim', (c) => {
    const claim = claimForWorker(context)

    c.header('Cache-Control', 'no-store')

    if (claim !== null) {
      return c.json<WorkerClaim>(claim)
    }

    const seconds = pausedSeconds(context)

    if (seconds !== null) {
      c.header('Retry-After', String(seconds))
    }

    return c.body(null, 204)
  })

  routes.post('/checks/:id/heartbeat', async (c) => {
    const id = parseId(c.req.param('id'))
    const input = await readValidBody(c, validateHeartbeat)

    if (!input.ok) {
      return input.response
    }

    return updateAnswer(c, id === null ? 'not_found' : recordHeartbeat(context, id, input.value))
  })

  routes.post('/checks/:id/result', async (c) => {
    const id = parseId(c.req.param('id'))
    const input = await readValidBody(c, validateWorkerResult)

    if (!input.ok) {
      return input.response
    }

    return updateAnswer(c, id === null ? 'not_found' : recordResult(context, id, input.value))
  })

  return routes
}
