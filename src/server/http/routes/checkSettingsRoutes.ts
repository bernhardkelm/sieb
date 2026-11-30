import type { Context } from 'hono'
import { Hono } from 'hono'

import type { CheckSettings, CheckSettingsChangesResponse } from '#core/checkSettings.ts'
import type { ErrorBody } from '#core/errorApiTypes.ts'
import { validateModelSettings } from '#core/modelSettingsValidation.ts'
import { validateWebHostSettings } from '#core/webHosts/webHostSettingsValidation.ts'
import type { CheckContext } from '#server/checks/checkContext.ts'
import {
  readSettings,
  saveModels,
  saveWebHosts,
  type SettingsCommandResult,
} from '#server/checks/checkSettingsCommands.ts'
import { readSettingsChanges } from '#server/db/checkSettingsChanges.ts'
import type { AppEnv } from '#server/http/AppEnv.ts'
import { requireActor } from '#server/http/identity.ts'
import { noStore } from '#server/http/noStore.ts'
import { parseId } from '#server/http/pathParams.ts'
import { readValidBody } from '#server/http/requestBody.ts'
import { validationFailed } from '#server/http/responses.ts'

/**
 * Answers a save: the stored settings, or 409 with the reason nothing was stored.
 * @param {Context<AppEnv>} c - Request context
 * @param {SettingsCommandResult} result - Outcome
 * @returns {Response} - Response
 */
const saveAnswer = (c: Context<AppEnv>, result: SettingsCommandResult): Response =>
  result.ok
    ? c.json<CheckSettings>(result.settings)
    : c.json<ErrorBody>({ error: result.error }, 409)

/**
 * Creates the Auto-check settings routes for signed-in users: GET / answers the settings,
 * PUT /models saves model and effort, PUT /web-hosts the hosts WebFetch may reach, both only while
 * the version they are based on is current (409 settings_changed), GET /changes pages through the
 * change log. While Auto-check is off every request answers 404 checks_disabled.
 * @param {CheckContext | null} context - Check context, null while SIEB_CHECKS_ENABLED is off
 * @returns {Hono<AppEnv>} - Routes, mounted at /api/check-settings
 */
export const createCheckSettingsRoutes = (context: CheckContext | null): Hono<AppEnv> => {
  const routes = new Hono<AppEnv>()

  routes.use('*', async (c, next) => {
    if (c.get('actor') === null) {
      return c.json<ErrorBody>({ error: 'unauthorized' }, 401)
    }

    await next()
  })
  routes.use('*', noStore())

  if (context === null) {
    routes.all('*', (c) => c.json<ErrorBody>({ error: 'checks_disabled' }, 404))
    return routes
  }

  routes.get('/', (c) => c.json<CheckSettings>(readSettings(context)))

  routes.put('/models', async (c) => {
    const input = await readValidBody(c, validateModelSettings)

    return input.ok
      ? saveAnswer(c, saveModels(context, requireActor(c), input.value))
      : input.response
  })

  routes.put('/web-hosts', async (c) => {
    const input = await readValidBody(c, validateWebHostSettings)

    return input.ok
      ? saveAnswer(c, saveWebHosts(context, requireActor(c), input.value))
      : input.response
  })

  routes.get('/changes', (c) => {
    const raw = c.req.query('before')
    const before = raw === undefined ? null : parseId(raw)

    return raw !== undefined && before === null
      ? validationFailed(c, [{ field: 'before', code: 'invalid' }])
      : c.json<CheckSettingsChangesResponse>(readSettingsChanges(context.db, before))
  })

  return routes
}
