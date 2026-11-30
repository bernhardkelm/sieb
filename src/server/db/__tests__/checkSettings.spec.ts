// @vitest-environment node
import { describe, expect, it } from 'vitest'

import {
  buildInitialModels,
  buildModelChoices,
  buildModelInput,
} from '#core/__tests__/modelInput.ts'
import type { CheckSettingsChange, WebHostSettingsInput } from '#core/checkSettings.ts'
import { SYSTEM_ACTOR } from '#core/decisionEvent.ts'
import { DEFAULT_WEB_HOSTS } from '#core/webHosts/defaultWebHosts.ts'
import { readSettingsChanges } from '#server/db/checkSettingsChanges.ts'
import { readCheckSettings } from '#server/db/checkSettingsRepository.ts'
import { readClaimSettings } from '#server/db/claimSettings.ts'
import { MEMORY_DB, openDatabase } from '#server/db/openDatabase.ts'
import { saveModelSettings } from '#server/db/saveModelSettings.ts'
import { saveWebHostSettings } from '#server/db/saveWebHostSettings.ts'

const FINDING = { kev: false, severity: 'Medium', exposure: null } as const
const PLAIN = { escalated: false, privateAccess: false }
const NOW = new Date('2026-06-01T12:00:00.000Z')
const LATER = new Date('2026-06-02T12:00:00.000Z')
const HOSTS: WebHostSettingsInput = {
  version: 0,
  source: 'sieb',
  disabled: ['quay.io'],
  own: ['docs.vendor.org'],
}

/**
 * Saves hosts as a user.
 * @param {ReturnType<typeof openDatabase>} db - Database
 * @param {Partial<WebHostSettingsInput>} input - Fields to change
 * @param {{ actor?: string; privateAccess?: boolean; now?: Date }} save - Who saves and how
 * @returns {ReturnType<typeof saveWebHostSettings>} - Result
 */
const saveHosts = (
  db: ReturnType<typeof openDatabase>,
  input: Partial<WebHostSettingsInput>,
  save: { actor?: string; privateAccess?: boolean; now?: Date } = {},
) =>
  saveWebHostSettings(
    db,
    { ...HOSTS, ...input },
    { actor: 'alice', privateAccess: false, now: NOW, ...save },
  )

/**
 * Lists the logged changes without those sieb made by itself.
 * @param {ReturnType<typeof openDatabase>} db - Database
 * @returns {CheckSettingsChange[]} - Changes, newest first
 */
const changesOfUsers = (db: ReturnType<typeof openDatabase>): CheckSettingsChange[] =>
  readSettingsChanges(db).changes.filter(({ by }) => by !== SYSTEM_ACTOR)

describe('saveModelSettings', () => {
  it('stores model and effort, logs each change and raises the version', () => {
    const db = openDatabase(MEMORY_DB)

    expect(
      saveModelSettings(
        db,
        buildInitialModels({ default: { model: 'sonnet', effort: 'max' } }),
        'alice',
        NOW,
      ),
    ).toEqual({
      ok: true,
      changes: [
        { kind: 'model', subject: 'default', before: 'opus', after: 'sonnet' },
        { kind: 'effort', subject: 'default', before: 'high', after: 'max' },
      ],
    })
    expect(readCheckSettings(db).models).toEqual({
      ...buildInitialModels({ default: { model: 'sonnet', effort: 'max' } }),
      version: 2,
    })
    expect(readClaimSettings(db, FINDING, PLAIN)).toEqual({
      tier: 'rest',
      settings: { model: 'sonnet', effort: 'medium', webHosts: null },
    })
  })

  it('refuses a save based on an older version and stores nothing', () => {
    const db = openDatabase(MEMORY_DB)
    const first = buildInitialModels({ default: { model: 'sonnet', effort: 'high' } })

    saveModelSettings(db, first, 'alice', NOW)

    expect(
      saveModelSettings(
        db,
        buildModelInput({ choices: { default: { model: 'haiku', effort: null } } }),
        'bob',
        NOW,
      ),
    ).toEqual({ ok: false, error: 'settings_changed' })
    expect(readCheckSettings(db).models.choices).toEqual(first.choices)
    expect(changesOfUsers(db)).toHaveLength(1)
  })

  it('keeps the version and the log when nothing changed', () => {
    const db = openDatabase(MEMORY_DB)
    const input = buildInitialModels()

    expect(saveModelSettings(db, input, 'alice', NOW)).toEqual({ ok: true, changes: [] })
    expect(readCheckSettings(db).models.version).toBe(1)
    expect(changesOfUsers(db)).toEqual([])
  })

  it('keeps the rows of tiers this version does not know', () => {
    const db = openDatabase(MEMORY_DB)

    db.exec(`INSERT INTO check_model_choices VALUES ('future', 'opus', 'max')`)
    saveModelSettings(
      db,
      buildModelInput({ choices: { default: { model: 'haiku', effort: null } } }),
      'alice',
      NOW,
    )

    expect(readCheckSettings(db).models.choices).toEqual(
      buildModelChoices({ default: { model: 'haiku' } }),
    )
    expect(db.prepare("SELECT model FROM check_model_choices WHERE tier = 'future'").get()).toEqual(
      { model: 'opus' },
    )
  })
})

describe('the tiers and the escalation', () => {
  it('are stored together and log each change with its tier', () => {
    const db = openDatabase(MEMORY_DB)
    const input = buildModelInput({
      choices: {
        default: { model: 'opus', effort: 'high' },
        kev: { model: 'opus', effort: 'max' },
        rest: { model: 'sonnet', effort: 'medium' },
      },
      escalation: { enabled: false, model: 'claude-opus-4-1', effort: 'max' },
    })

    expect(saveModelSettings(db, input, 'alice', NOW)).toEqual({
      ok: true,
      changes: [
        { kind: 'model', subject: 'kev', before: null, after: 'opus' },
        { kind: 'effort', subject: 'kev', before: 'xhigh', after: 'max' },
        { kind: 'model', subject: 'rest', before: null, after: 'sonnet' },
        { kind: 'escalation', subject: null, before: 'on', after: 'off' },
        { kind: 'escalation_model', subject: null, before: 'opus', after: 'claude-opus-4-1' },
        { kind: 'escalation_effort', subject: null, before: 'high', after: 'max' },
      ],
    })
    expect(readCheckSettings(db).models).toEqual({ ...input, version: 2 })
    expect(changesOfUsers(db)).toHaveLength(6)
  })

  it('leave every claim to the worker once everything was cleared', () => {
    const db = openDatabase(MEMORY_DB)

    saveModelSettings(db, buildModelInput(), 'alice', NOW)

    for (const finding of [FINDING, { ...FINDING, kev: true }]) {
      expect(readClaimSettings(db, finding, PLAIN).settings).toEqual({
        model: null,
        effort: null,
        webHosts: null,
      })
    }
  })

  it('keep their own value when only the default is cleared', () => {
    const db = openDatabase(MEMORY_DB)

    saveModelSettings(db, buildInitialModels({ default: {} }), 'alice', NOW)

    for (const [finding, effort] of [
      [{ ...FINDING, kev: true }, 'xhigh'],
      [{ ...FINDING, severity: 'Critical' }, null],
      [{ ...FINDING, severity: 'High' }, null],
      [FINDING, 'medium'],
    ] as const) {
      expect(readClaimSettings(db, finding, PLAIN).settings).toEqual({
        model: null,
        effort,
        webHosts: null,
      })
    }
  })

  it('send the escalation pair only for an escalated check', () => {
    const db = openDatabase(MEMORY_DB)

    saveModelSettings(db, buildModelInput({ choices: { rest: { model: 'sonnet' } } }), 'alice', NOW)
    expect(readClaimSettings(db, FINDING, PLAIN)).toMatchObject({
      tier: 'rest',
      settings: { model: 'sonnet', effort: null },
    })
    expect(readClaimSettings(db, FINDING, { ...PLAIN, escalated: true })).toMatchObject({
      tier: 'rest',
      settings: { model: 'opus', effort: 'high' },
    })
  })
})

describe('saveWebHostSettings', () => {
  it('stores the list, logs host by host and keeps who added a host that stays', () => {
    const db = openDatabase(MEMORY_DB)

    saveHosts(db, {})
    saveHosts(
      db,
      { version: 1, disabled: ['ghcr.io'], own: ['docs.vendor.org', '*.vendor.net'] },
      { actor: 'bob', now: LATER },
    )

    expect(readCheckSettings(db).webHosts).toEqual({
      version: 2,
      source: 'sieb',
      disabled: ['ghcr.io'],
      own: [
        { host: 'docs.vendor.org', addedBy: 'alice', addedAt: NOW.toISOString(), confirmed: false },
        { host: '*.vendor.net', addedBy: 'bob', addedAt: LATER.toISOString(), confirmed: false },
      ],
    })
    expect(changesOfUsers(db).map(({ by, kind, subject }) => [by, kind, subject])).toEqual([
      ['bob', 'host_enabled', 'quay.io'],
      ['bob', 'host_disabled', 'ghcr.io'],
      ['bob', 'host_added', '*.vendor.net'],
      ['alice', 'host_disabled', 'quay.io'],
      ['alice', 'host_added', 'docs.vendor.org'],
      ['alice', 'hosts_source', null],
    ])

    const hosts = readClaimSettings(db, FINDING, PLAIN).settings.webHosts

    expect(hosts).toContain('quay.io')
    expect(hosts).not.toContain('ghcr.io')
    expect(hosts?.slice(-2)).toEqual(['docs.vendor.org', '*.vendor.net'])
  })

  it('refuses a save based on an older version and versions hosts apart from models', () => {
    const db = openDatabase(MEMORY_DB)

    saveModelSettings(
      db,
      buildModelInput({ choices: { default: { model: 'opus', effort: null } } }),
      'bob',
      NOW,
    )
    expect(saveHosts(db, {}).ok).toBe(true)
    expect(saveHosts(db, { own: [] }, { actor: 'bob' })).toEqual({
      ok: false,
      error: 'settings_changed',
    })
    expect(readCheckSettings(db).webHosts.own).toHaveLength(1)
  })

  it('keeps the list while the worker decides and sends none of it', () => {
    const db = openDatabase(MEMORY_DB)

    saveHosts(db, {})
    saveHosts(db, { version: 1, source: 'worker' })

    expect(readCheckSettings(db).webHosts.own).toHaveLength(1)
    expect(readClaimSettings(db, FINDING, PLAIN).settings.webHosts).toBeNull()
  })

  it('sends an empty list when every host is off, not none', () => {
    const db = openDatabase(MEMORY_DB)

    saveHosts(db, { disabled: [...DEFAULT_WEB_HOSTS], own: [] })

    expect(readClaimSettings(db, FINDING, PLAIN).settings.webHosts).toEqual([])
  })

  it('leaves a stored host out of the claim that the rules refuse meanwhile', () => {
    const db = openDatabase(MEMORY_DB)

    saveHosts(db, {})
    db.exec(
      `INSERT INTO check_web_hosts VALUES ('own', 'sieb.svc.cluster.local', 'mallory', 't', 1)`,
    )

    expect(readClaimSettings(db, FINDING, PLAIN).settings.webHosts).not.toContain(
      'sieb.svc.cluster.local',
    )
  })
})

describe('readSettingsChanges', () => {
  it('pages newest first', () => {
    const db = openDatabase(MEMORY_DB)

    saveHosts(db, { own: ['a.vendor.org', 'b.vendor.org'], disabled: [] })

    const first = readSettingsChanges(db, null, 2)

    expect(first.changes.map(({ subject }) => subject)).toEqual(['b.vendor.org', 'a.vendor.org'])
    expect(first.next).not.toBeNull()
    expect(readSettingsChanges(db, first.next, 1).changes).toMatchObject([
      { kind: 'hosts_source', before: 'worker', after: 'sieb' },
    ])
    expect(readSettingsChanges(db, first.next)).toMatchObject({
      changes: [
        { kind: 'hosts_source' },
        ...Array.from({ length: 4 }, () => ({ by: SYSTEM_ACTOR })),
      ],
      next: null,
    })
  })
})
