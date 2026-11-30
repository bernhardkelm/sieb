import { SHARED_SUFFIXES } from '#core/webHosts/sharedHostSuffixes.ts'

/**
 * Names that resolve inside a cluster, a host or a private network, are reserved for special use
 * (RFC 6761, RFC 8375, RFC 9476, the ICANN collision names) or have no public DNS. Each covers
 * itself and every name below it.
 */
const INTERNAL_SUFFIXES = [
  'localhost',
  'localdomain',
  'localnet',
  'local',
  'internal',
  'intern',
  'intranet',
  'lan',
  'home',
  'corp',
  'mail',
  'private',
  'domain',
  'workgroup',
  'router',
  'gateway',
  'belkin',
  'vpn',
  'arpa',
  'test',
  'example',
  'invalid',
  'onion',
  'alt',
  'i2p',
  'gnu',
  'zkey',
  'exit',
  'bit',
  'svc',
  'pod',
  'cluster',
  'kubernetes',
  'default',
  'consul',
  'fritz.box',
  'ts.net',
]

/**
 * Public DNS names that answer with loopback or private addresses, chosen by the name itself. Best
 * effort, anyone can register another one, the NetworkPolicy of the worker is the boundary.
 */
const ADDRESS_SUFFIXES = [
  'nip.io',
  'sslip.io',
  'xip.io',
  'traefik.me',
  'localtest.me',
  'lvh.me',
  'lacolhost.com',
  'vcap.me',
  'localho.st',
  'rbndr.us',
  '1u.ms',
  'local.gd',
  'localhost.direct',
  'lan.direct',
  'plex.direct',
  'fuf.me',
  'yoogle.com',
  'smackaho.st',
  '42foo.com',
  'backname.io',
]

// second levels below which country registries sell names, such as co.uk
const COUNTRY_SECOND_LEVEL =
  /^(ac|blog|co|com|edu|gen|go|gob|gouv|gov|gv|id|ind|info|ltd|me|mil|ne|net|nhs|nom|or|org|plc|sch|web)\.[a-z]{2}$/

/**
 * Returns whether a name is a suffix or a name below it.
 * @param {string} name - Host name
 * @param {string} suffix - Suffix
 * @returns {boolean} - True when the suffix covers the name
 */
const below = (name: string, suffix: string): boolean =>
  name === suffix || name.endsWith(`.${suffix}`)

/**
 * Returns whether a name is internal, special-use or resolves to a private address by design.
 * @param {string} name - Lower-case host name without wildcard
 * @returns {boolean} - True for a name WebFetch must not be pointed at
 */
export const isRefusedHostName = (name: string): boolean =>
  [...INTERNAL_SUFFIXES, ...ADDRESS_SUFFIXES].some((suffix) => below(name, suffix))

/**
 * Returns whether a wildcard over a domain would allow hosts of strangers: a registry suffix such
 * as co.uk, a shared hosting domain, a domain below one or one that contains one. Best effort like
 * every list of names.
 * @param {string} domain - Lower-case domain below the wildcard
 * @returns {boolean} - True when the wildcard is too broad
 */
export const isSharedDomain = (domain: string): boolean =>
  COUNTRY_SECOND_LEVEL.test(domain) ||
  SHARED_SUFFIXES.some((suffix) => below(domain, suffix) || below(suffix, domain))
