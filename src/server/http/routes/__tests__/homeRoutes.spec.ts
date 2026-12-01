// @vitest-environment node
import { describe, expect, it } from 'vitest'

import type { HomeResponse } from '#core/homeApiTypes.ts'
import { requestJson, syncedTestApp } from '#server/http/__tests__/appFixtures.ts'

describe('home routes', () => {
  it('answers no actions without a planned fix', async () => {
    const { app } = await syncedTestApp()

    expect(await requestJson<HomeResponse>(app, '/api/home')).toEqual({
      status: 200,
      body: { actions: [] },
    })
  })
})
