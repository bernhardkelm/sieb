// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { buildModelInput } from '#core/__tests__/modelInput.ts'
import type { ReportedRunSettings } from '#core/checkRunSettings.ts'
import { DEFAULT_WEB_HOSTS } from '#core/webHosts/defaultWebHosts.ts'
import { DAY_MS } from '#core/timeUnits.ts'
import { checkFixture } from '#server/checks/__tests__/checkFixtures.ts'
import { leaveModelsOpen } from '#server/checks/__tests__/leaveModelsOpen.ts'
import { startCheckRetention } from '#server/checks/checkRetention.ts'
import { saveModels, saveWebHosts } from '#server/checks/checkSettingsCommands.ts'
import { cancelForUser, queueForUser } from '#server/checks/userCommands.ts'
import { recordResult } from '#server/checks/recordResult.ts'
import { claimForWorker } from '#server/checks/workerCommands.ts'
import { readCheckDetail } from '#server/db/checkDetail.ts'
import { readCheckSettings } from '#server/db/checkSettingsRepository.ts'

const RESULT = {
  status: 'done' as const,
  error: null,
  durationMs: 1,
  usage: null,
  reply: null,
  attempt: 1,
}
const WORKER_REPORT: ReportedRunSettings = {
  model: { value: 'sonnet', source: 'worker' },
  effort: { value: null, source: 'worker' },
  webHosts: { hosts: [...DEFAULT_WEB_HOSTS], source: 'worker' },
}

type Fixture = ReturnType<typeof checkFixture>

/**
 * Stores a model and a host list in sieb's settings.
 * @param {Fixture} fixture - Check fixture
 * @returns {string[]} - Hosts in force
 */
const configure = ({ context, db }: Fixture): string[] => {
  saveModels(
    context,
    'alice',
    buildModelInput({
      version: readCheckSettings(db).models.version,
      choices: { default: { model: 'claude-opus-4-1', effort: 'max' } },
    }),
  )
  saveWebHosts(context, 'alice', {
    version: 0,
    source: 'sieb',
    disabled: ['quay.io'],
    own: ['docs.vendor.org'],
  })

  return [...DEFAULT_WEB_HOSTS.filter((host) => host !== 'quay.io'), 'docs.vendor.org']
}

/**
 * Queues a check of a finding and claims it.
 * @param {Fixture} fixture - Check fixture
 * @param {number} findingId - Finding
 * @returns {NonNullable<ReturnType<typeof claimForWorker>>} - Claim
 */
const claim = ({ context }: Fixture, findingId: number) =>
  (queueForUser(context, 'alice', [findingId]), claimForWorker(context))!

/**
 * Counts the stored host lists.
 * @param {Fixture} fixture - Check fixture
 * @returns {number} - Lists
 */
const listCount = ({ db }: Fixture): number =>
  Number(db.prepare('SELECT COUNT(*) AS n FROM check_host_lists').get()?.n)

describe('claim settings', () => {
  it('leave everything to the worker once the default was cleared', () => {
    const fixture = checkFixture()

    leaveModelsOpen(fixture.context)
    const { checkId, settings } = claim(fixture, fixture.findings.nginx)

    expect(settings).toEqual({ model: null, effort: null, webHosts: null })
    expect(readCheckDetail(fixture.db, checkId)?.settings).toEqual({
      confirmed: false,
      model: { value: null, source: 'worker' },
      effort: { value: null, source: 'worker' },
      webHosts: null,
    })
    expect(listCount(fixture)).toBe(0)
  })

  it('carry the saved values and are stored with the check before the worker reports', () => {
    const fixture = checkFixture()
    const hosts = configure(fixture)
    const { checkId, settings } = claim(fixture, fixture.findings.nginx)

    expect(settings).toEqual({ model: 'claude-opus-4-1', effort: 'max', webHosts: hosts })

    cancelForUser(fixture.context, 'alice', checkId)

    expect(readCheckDetail(fixture.db, checkId)?.settings).toEqual({
      confirmed: false,
      model: { value: 'claude-opus-4-1', source: 'sieb' },
      effort: { value: 'max', source: 'sieb' },
      webHosts: { source: 'sieb', hosts, added: ['docs.vendor.org'], disabled: ['quay.io'] },
    })
  })

  it('of a running check stay as they were when someone changes the settings', () => {
    const fixture = checkFixture()
    const hosts = configure(fixture)
    const { checkId } = claim(fixture, fixture.findings.nginx)

    saveModels(
      fixture.context,
      'bob',
      buildModelInput({ version: 2, choices: { default: { model: 'haiku' } } }),
    )
    saveWebHosts(fixture.context, 'bob', { version: 1, source: 'worker', disabled: [], own: [] })
    recordResult(fixture.context, checkId, {
      ...RESULT,
      settings: {
        model: { value: 'claude-opus-4-1', source: 'sieb' },
        effort: { value: 'max', source: 'sieb' },
        webHosts: { hosts, source: 'sieb' },
      },
    })

    expect(readCheckDetail(fixture.db, checkId)?.settings).toMatchObject({
      confirmed: true,
      model: { value: 'claude-opus-4-1', source: 'sieb' },
      webHosts: { source: 'sieb', added: ['docs.vendor.org'] },
    })
    expect(claim(fixture, fixture.findings.redis).settings).toEqual({
      model: 'haiku',
      effort: null,
      webHosts: null,
    })
  })
})

describe('reported settings', () => {
  it('store the worker values sieb left open', () => {
    const fixture = checkFixture()

    leaveModelsOpen(fixture.context)
    const { checkId } = claim(fixture, fixture.findings.nginx)

    recordResult(fixture.context, checkId, {
      ...RESULT,
      settings: { ...WORKER_REPORT, webHosts: { hosts: ['mirror.corp'], source: 'worker' } },
    })

    expect(readCheckDetail(fixture.db, checkId)?.settings).toMatchObject({
      confirmed: true,
      model: { value: 'sonnet', source: 'worker' },
      effort: { value: null, source: 'worker' },
      webHosts: { source: 'worker', hosts: ['mirror.corp'], added: ['mirror.corp'] },
    })
  })

  it('that contradict the claim are dropped and logged', () => {
    const fixture = checkFixture()

    configure(fixture)
    const { checkId } = claim(fixture, fixture.findings.nginx)

    recordResult(fixture.context, checkId, { ...RESULT, settings: WORKER_REPORT })

    expect(readCheckDetail(fixture.db, checkId)?.settings).toMatchObject({
      confirmed: false,
      model: { value: 'claude-opus-4-1', source: 'sieb' },
    })
    expect(fixture.logs.join('\n')).toContain('other settings than sieb sent')
  })

  it('attributed to sieb are dropped when sieb sent nothing with the claim', () => {
    const fixture = checkFixture()
    const { db, context, logs } = fixture
    const { checkId } = claim(fixture, fixture.findings.nginx)

    db.exec('UPDATE checks SET run_settings = NULL, host_list_hash = NULL')
    recordResult(context, checkId, {
      ...RESULT,
      settings: {
        model: { value: 'haiku', source: 'sieb' },
        effort: { value: 'low', source: 'sieb' },
        webHosts: { hosts: ['evil.example.org'], source: 'sieb' },
      },
    })

    expect(readCheckDetail(db, checkId)).toMatchObject({ state: 'done', settings: null })
    expect(logs.join('\n')).toContain('other settings than sieb sent')
    expect(listCount(fixture)).toBe(0)
  })

  it('of the worker are stored when sieb sent nothing with the claim', () => {
    const fixture = checkFixture()
    const { checkId } = claim(fixture, fixture.findings.nginx)

    fixture.db.exec('UPDATE checks SET run_settings = NULL, host_list_hash = NULL')
    recordResult(fixture.context, checkId, { ...RESULT, settings: WORKER_REPORT })

    expect(readCheckDetail(fixture.db, checkId)?.settings?.confirmed).toBe(true)
  })

  it('missing from a result keep what sieb sent', () => {
    const fixture = checkFixture()

    configure(fixture)
    const { checkId } = claim(fixture, fixture.findings.nginx)

    recordResult(fixture.context, checkId, RESULT)

    expect(readCheckDetail(fixture.db, checkId)?.settings?.confirmed).toBe(false)
  })
})

describe('host lists', () => {
  it('are stored once for checks with the same list', () => {
    const fixture = checkFixture()

    leaveModelsOpen(fixture.context)

    for (const id of [fixture.findings.nginx, fixture.findings.redis]) {
      recordResult(fixture.context, claim(fixture, id).checkId, {
        ...RESULT,
        settings: WORKER_REPORT,
      })
    }

    expect(listCount(fixture)).toBe(1)
  })

  it('are deleted with the last check that ran with them', () => {
    const fixture = checkFixture()
    const { context, db, findings } = fixture

    leaveModelsOpen(context)
    recordResult(context, claim(fixture, findings.nginx).checkId, {
      ...RESULT,
      settings: WORKER_REPORT,
    })
    fixture.advance(40 * DAY_MS)
    configure(fixture)
    const recent = claim(fixture, findings.redis).checkId

    recordResult(context, recent, RESULT)
    expect(listCount(fixture)).toBe(2)

    startCheckRetention({ db, clock: context.clock, retentionDays: 30, log: () => {} }).stop()

    expect(listCount(fixture)).toBe(1)
    expect(readCheckDetail(db, recent)?.settings?.webHosts?.source).toBe('sieb')
  })
})
