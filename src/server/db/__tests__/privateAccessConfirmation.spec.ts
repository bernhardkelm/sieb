// @vitest-environment node
import { describe, expect, it } from 'vitest'

import type { WebHostSettingsInput } from '#core/checkSettings.ts'
import { DEFAULT_WEB_HOSTS } from '#core/webHosts/defaultWebHosts.ts'
import { readSettingsChanges } from '#server/db/checkSettingsChanges.ts'
import { readCheckSettings } from '#server/db/checkSettingsRepository.ts'
import { readClaimSettings } from '#server/db/claimSettings.ts'
import { MEMORY_DB, openDatabase } from '#server/db/openDatabase.ts'
import { saveWebHostSettings } from '#server/db/saveWebHostSettings.ts'

const FINDING = { kev: false, severity: 'Medium', exposure: null } as const
const NOW = new Date('2026-06-01T12:00:00.000Z')
const REFUSED = { ok: false, error: 'private_access_confirm_required' }
const HOSTS: Omit<WebHostSettingsInput, 'version'> = {
  source: 'sieb',
  disabled: ['quay.io'],
  own: ['docs.vendor.org'],
}

/**
 * Opens a database with a save command at the current version and a reader of the claim.
 * @returns {{ save: (input: Partial<WebHostSettingsInput>, privateAccess?: boolean) => ReturnType<typeof saveWebHostSettings>; hosts: (privateAccess?: boolean) => string[] | null; log: () => string[]; own: () => Record<string, boolean> }} - Commands, private access is on by default
 */
const setup = () => {
  const db = openDatabase(MEMORY_DB)

  return {
    save: (input: Partial<WebHostSettingsInput>, privateAccess = true) =>
      saveWebHostSettings(
        db,
        { version: readCheckSettings(db).webHosts.version, ...HOSTS, ...input },
        { actor: 'alice', privateAccess, now: NOW },
      ),
    hosts: (privateAccess = true) =>
      readClaimSettings(db, FINDING, { escalated: false, privateAccess }).settings.webHosts,
    log: () =>
      readSettingsChanges(db)
        .changes.map(({ kind, subject, after }) => [kind, subject ?? after].join(' '))
        .reverse(),
    own: () =>
      Object.fromEntries(
        readCheckSettings(db).webHosts.own.map(({ host, confirmed }) => [host, confirmed]),
      ),
  }
}

describe('the confirmation while private access is on', () => {
  it('is required to add an own host, a refusal stores nothing', () => {
    const { save, log, own } = setup()

    save({ own: [], confirmPrivate: true })

    const before = log()

    expect(save({})).toEqual(REFUSED)
    expect(save({ confirmPrivate: false })).toEqual(REFUSED)
    expect(own()).toEqual({})
    expect(log()).toEqual(before)
    expect(save({ confirmPrivate: true }).ok).toBe(true)
    expect(own()).toEqual({ 'docs.vendor.org': true })
  })

  it('is required to switch a built-in host on again', () => {
    const { save, hosts, log } = setup()

    save({ own: [], confirmPrivate: true })
    expect(save({ own: [], disabled: [] })).toEqual(REFUSED)
    expect(hosts()).not.toContain('quay.io')
    expect(save({ own: [], disabled: [], confirmPrivate: true }).ok).toBe(true)
    expect(hosts()).toContain('quay.io')
    expect(log().slice(-2)).toEqual(['host_enabled quay.io', 'private_access confirmed'])
  })

  it.each<[string, Partial<WebHostSettingsInput>]>([
    ['with own hosts', {}],
    ['without own hosts', { own: [] }],
    ['with every host switched off', { own: [], disabled: [...DEFAULT_WEB_HOSTS] }],
  ])('is required to put the list in force %s, the list of the worker is unknown', (_, input) => {
    const { save, hosts, log } = setup()

    expect(save({ ...input, source: 'worker' }).ok).toBe(true)
    expect(save(input)).toEqual(REFUSED)
    expect(hosts()).toBeNull()
    expect(save({ ...input, confirmPrivate: true }).ok).toBe(true)
    expect(hosts()).not.toBeNull()
    expect(log()).toContain('private_access confirmed')
  })

  it('is required to hand the decision back to the worker', () => {
    const { save, log } = setup()

    save({ own: [], disabled: [], confirmPrivate: true })
    expect(save({ source: 'worker', own: [], disabled: [] })).toEqual(REFUSED)
    expect(save({ source: 'worker', own: [], disabled: [], confirmPrivate: true }).ok).toBe(true)
    expect(log().slice(-2)).toEqual(['hosts_source worker', 'private_access confirmed'])
  })

  it('is not asked for a narrower list, an unchanged one or while the worker decides', () => {
    const { save } = setup()

    save({ confirmPrivate: true })
    expect(save({})).toEqual({ ok: true, changes: [] })
    expect(save({ disabled: ['quay.io', 'ghcr.io'] }).ok).toBe(true)
    expect(save({ disabled: ['quay.io', 'ghcr.io'], own: [] }).ok).toBe(true)
    save({ source: 'worker', confirmPrivate: true })
    expect(save({ source: 'worker', disabled: [], own: ['a.vendor.org'] }).ok).toBe(true)
  })
})

describe('own hosts saved while private access was off', () => {
  it('stay out of the claim once it is on, the rest of the list applies', () => {
    const { save, hosts, own } = setup()

    save({ confirmPrivate: true })
    save({ own: ['docs.vendor.org', '*.vendor.net'] }, false)

    expect(own()).toEqual({ 'docs.vendor.org': true, '*.vendor.net': false })
    expect(hosts(false)).toContain('*.vendor.net')
    expect(hosts()).not.toContain('*.vendor.net')
    expect(hosts()).toContain('docs.vendor.org')
    expect(hosts()).toContain('github.com')
    expect(hosts()).not.toContain('quay.io')
  })

  it('take effect once somebody confirms them, logged host by host', () => {
    const { save, hosts, log } = setup()

    save({ own: ['a.vendor.org', 'b.vendor.org'] }, false)
    expect(hosts()).not.toContain('a.vendor.org')
    expect(save({ own: ['a.vendor.org', 'b.vendor.org'], confirmPrivate: true })).toEqual({
      ok: true,
      changes: [
        { kind: 'host_confirmed', subject: 'a.vendor.org', before: null, after: null },
        { kind: 'host_confirmed', subject: 'b.vendor.org', before: null, after: null },
      ],
    })
    expect(hosts()?.slice(-2)).toEqual(['a.vendor.org', 'b.vendor.org'])
    expect(log().slice(-2)).toEqual(['host_confirmed a.vendor.org', 'host_confirmed b.vendor.org'])
  })

  it('stay unconfirmed through a save that asks for nothing', () => {
    const { save, own } = setup()

    save({ own: ['a.vendor.org', 'b.vendor.org'] }, false)
    expect(save({ own: ['a.vendor.org'] }).ok).toBe(true)
    expect(own()).toEqual({ 'a.vendor.org': false })
  })

  it('are not confirmed by a flag sent while it is off, or by a host added again', () => {
    const { save, own } = setup()

    save({ confirmPrivate: true }, false)
    expect(own()).toEqual({ 'docs.vendor.org': false })
    save({ confirmPrivate: true })
    expect(own()).toEqual({ 'docs.vendor.org': true })
    save({ own: [] }, false)
    save({}, false)
    expect(own()).toEqual({ 'docs.vendor.org': false })
  })

  it('are not confirmed by a switch to the worker', () => {
    const { save, own } = setup()

    save({}, false)
    save({ source: 'worker', confirmPrivate: true })
    expect(own()).toEqual({ 'docs.vendor.org': false })
  })
})
