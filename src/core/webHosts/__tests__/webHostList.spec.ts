import { describe, expect, it } from 'vitest'

import { DEFAULT_WEB_HOSTS } from '#core/webHosts/defaultWebHosts.ts'
import { ownHostProblems } from '#core/webHosts/ownHostProblems.ts'
import { effectiveWebHosts, webHostDifference } from '#core/webHosts/webHostList.ts'
import { MAX_OWN_WEB_HOSTS, MAX_WEB_HOSTS } from '#core/webHosts/webHostSyntax.ts'

describe('effectiveWebHosts', () => {
  it('is the built-in list without the disabled hosts plus the own ones', () => {
    expect(effectiveWebHosts({ disabled: [], own: [] })).toEqual(DEFAULT_WEB_HOSTS)

    const hosts = effectiveWebHosts({
      disabled: ['quay.io', 'ghcr.io'],
      own: ['docs.vendor.org', '*.vendor.org'],
    })

    expect(hosts).toHaveLength(DEFAULT_WEB_HOSTS.length)
    expect(hosts).not.toContain('quay.io')
    expect(hosts.slice(-2)).toEqual(['docs.vendor.org', '*.vendor.org'])
  })

  it('is empty when every host is off', () => {
    expect(effectiveWebHosts({ disabled: DEFAULT_WEB_HOSTS, own: [] })).toEqual([])
  })

  it('leaves out stored own hosts the rules refuse, so it only gets narrower', () => {
    const own = ['10.0.0.1', 'sieb.svc.cluster.local', 'EVIL.org', '*.com', 'ok.vendor.org']

    expect(effectiveWebHosts({ disabled: DEFAULT_WEB_HOSTS, own })).toEqual(['ok.vendor.org'])
  })

  it('leaves out a wildcard that would allow a disabled host again', () => {
    expect(
      effectiveWebHosts({ disabled: ['packages.debian.org'], own: ['*.debian.org'] }),
    ).not.toContain('*.debian.org')
  })

  it('fits the limit of a claim with the longest own list', () => {
    expect(DEFAULT_WEB_HOSTS.length + MAX_OWN_WEB_HOSTS).toBeLessThanOrEqual(MAX_WEB_HOSTS)
  })
})

describe('webHostDifference', () => {
  it('names the added and the missing built-in hosts', () => {
    const hosts = [...DEFAULT_WEB_HOSTS.filter((host) => host !== 'quay.io'), 'docs.vendor.org']

    expect(webHostDifference(hosts)).toEqual({ added: ['docs.vendor.org'], disabled: ['quay.io'] })
    expect(webHostDifference(DEFAULT_WEB_HOSTS)).toEqual({ added: [], disabled: [] })
  })
})

describe('ownHostProblems', () => {
  it('names duplicates, built-in hosts, wildcards over disabled hosts and refused hosts', () => {
    expect(
      ownHostProblems(
        ['a.vendor.org', 'a.vendor.org', 'quay.io', '*.debian.org', 'localhost', 7],
        ['packages.debian.org'],
      ),
    ).toEqual([
      { index: 1, code: 'duplicate' },
      { index: 2, code: 'built_in' },
      { index: 3, code: 'reenables_disabled' },
      { index: 4, code: 'internal_name' },
      { index: 5, code: 'invalid' },
    ])
  })

  it('refuses more than the limit as a whole', () => {
    const hosts = Array.from(
      { length: MAX_OWN_WEB_HOSTS + 1 },
      (_, index) => `h${index}.vendor.org`,
    )

    expect(ownHostProblems(hosts, [])).toEqual([{ index: null, code: 'too_many' }])
    expect(ownHostProblems(hosts.slice(1), [])).toEqual([])
  })
})
