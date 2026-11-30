// @vitest-environment node
import { describe, expect, it } from 'vitest'

import type { CheckUsageOverview } from '#core/checkUsage/overview.ts'
import {
  checkFixture,
  insertEndedCheck,
  PUBLIC_URL,
} from '#server/checks/__tests__/checkFixtures.ts'
import { requestJson, testAppDeps } from '#server/http/__tests__/appFixtures.ts'
import { createApp } from '#server/http/createApp.ts'

/**
 * Creates the app over a fixture with a check that ended half an hour before midnight in UTC.
 * @returns {ReturnType<typeof createApp>} - App, its clock stands at noon of the next day
 */
const setup = (): ReturnType<typeof createApp> => {
  const { db, context } = checkFixture()

  insertEndedCheck(db, { finishedAt: new Date('2026-05-31T23:30:00.000Z'), durationMs: 4000 })
  return createApp(testAppDeps({ db, mcpEnabled: true, publicUrl: PUBLIC_URL, checks: context }))
}

/**
 * Lists the days of an overview with checks.
 * @param {CheckUsageOverview} overview - Overview
 * @returns {string[]} - Days
 */
const activeDays = (overview: CheckUsageOverview): string[] =>
  overview.days.filter((day) => day.checks > 0).map((day) => day.day)

describe('GET /api/checks/usage', () => {
  it('cuts the days in the time zone of the query, UTC without one', async () => {
    const app = setup()
    const utc = await requestJson<CheckUsageOverview>(app, '/api/checks/usage')
    const berlin = await requestJson<CheckUsageOverview>(
      app,
      '/api/checks/usage?timeZone=Europe%2FBerlin',
    )

    expect(utc.status).toBe(200)
    expect(utc.body.timeZone).toBe('UTC')
    expect(activeDays(utc.body)).toEqual(['2026-05-31'])
    expect(berlin.body.timeZone).toBe('Europe/Berlin')
    expect(activeDays(berlin.body)).toEqual(['2026-06-01'])
    expect(berlin.body.windows).toEqual(utc.body.windows)
    expect(Object.keys(utc.body.windows)).toEqual(['last5Hours', 'last7Days', 'last30Days'])
  })

  it('refuses an unknown time zone', async () => {
    expect(await requestJson(setup(), '/api/checks/usage?timeZone=Mars%2FBase')).toEqual({
      status: 400,
      body: { error: 'validation', errors: [{ field: 'timeZone', code: 'invalid' }] },
    })
  })

  it('is never cached', async () => {
    const answer = await setup().request('/api/checks/usage')

    expect(answer.headers.get('cache-control')).toBe('no-store')
  })
})
