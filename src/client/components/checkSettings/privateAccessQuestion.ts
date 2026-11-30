import type { CheckSettings, SettingSource, WebHostSettingsInput } from '#core/checkSettings.ts'
import { webHostGrowth, type DecidedWebHosts } from '#core/webHosts/webHostGrowth.ts'

type StoredHosts = CheckSettings['webHosts']

/** A save that private access asks to confirm */
export interface PrivateAccessQuestion {
  input: WebHostSettingsInput
  source: SettingSource | null // who decides from now on, null when that stays
  hosts: string[] // hosts the confirmation allows
}

/**
 * Returns the own hosts of stored settings that are left out of the claims.
 * @param {StoredHosts | null} stored - Stored hosts, null before they loaded
 * @param {boolean} privateAccess - Whether private access is on
 * @returns {string[]} - Hosts, empty while the worker decides
 */
export const unconfirmedHosts = (stored: StoredHosts | null, privateAccess: boolean): string[] =>
  privateAccess && stored?.source === 'sieb'
    ? stored.own.filter(({ confirmed }) => !confirmed).map(({ host }) => host)
    : []

/**
 * Returns the question about a save. It names every host the confirmation covers, also the stored
 * ones nobody confirmed.
 * @param {StoredHosts | null} stored - Hosts the save is based on
 * @param {DecidedWebHosts} next - Hosts to store
 * @returns {PrivateAccessQuestion} - Question
 */
export const privateAccessQuestion = (
  stored: StoredHosts | null,
  { source, disabled, own }: DecidedWebHosts,
): PrivateAccessQuestion => {
  const base = {
    source: stored?.source ?? 'worker',
    disabled: stored?.disabled ?? [],
    own: stored?.own.map(({ host }) => host) ?? [],
  }
  const growth = webHostGrowth(base, { source, disabled, own })
  const waiting = unconfirmedHosts(stored, true).filter((host) => own.includes(host))

  return {
    input: {
      version: stored?.version ?? 0,
      source,
      disabled: [...disabled],
      own: [...own],
      confirmPrivate: true,
    },
    source: growth.source,
    hosts: [...new Set([...growth.own, ...(source === 'sieb' ? waiting : []), ...growth.builtIn])],
  }
}

/**
 * Returns the question that confirms the stored hosts as they are.
 * @param {StoredHosts} stored - Stored hosts
 * @returns {PrivateAccessQuestion} - Question
 */
export const storedHostsQuestion = (stored: StoredHosts): PrivateAccessQuestion =>
  privateAccessQuestion(stored, { ...stored, own: stored.own.map(({ host }) => host) })
