import type { DatabaseSync } from 'node:sqlite'

import type { ClaimSettings } from '#core/checkRunSettings.ts'
import { tierOf, type CheckTier, type TierFacts } from '#core/checkTier.ts'
import { resolveModelChoice } from '#core/modelChoice.ts'
import { effectiveWebHosts } from '#core/webHosts/webHostList.ts'
import { readCheckSettings, type StoredCheckSettings } from '#server/db/checkSettingsRepository.ts'

/** Settings of a claim with the tier they were resolved for */
export interface TierSettings {
  tier: CheckTier
  settings: ClaimSettings
}

/** What else decides the settings of a claim */
export interface ClaimFacts {
  escalated: boolean // whether the check is an escalated one
  privateAccess: boolean // whether private images and source are reachable
}

/**
 * Returns the hosts of a claim. While private access is on, an own host nobody confirmed under it is
 * left out, the rest of the list applies.
 * @param {StoredCheckSettings['webHosts']} webHosts - Stored hosts
 * @param {boolean} privateAccess - Whether private images and source are reachable
 * @returns {string[] | null} - Hosts, null while the worker decides
 */
const claimHosts = (
  { source, disabled, own }: StoredCheckSettings['webHosts'],
  privateAccess: boolean,
): string[] | null =>
  source === 'sieb'
    ? effectiveWebHosts({
        disabled,
        own: own.filter(({ confirmed }) => confirmed || !privateAccess).map(({ host }) => host),
      })
    : null

/**
 * Reads the settings a claim carries: the model and effort of the finding's tier, for an escalated
 * check the escalation pair, and the host list once sieb's list is in force.
 * @param {DatabaseSync} db - Open database
 * @param {TierFacts} finding - Finding as it is now
 * @param {ClaimFacts} facts - Kind of check and private access
 * @returns {TierSettings} - Tier, and settings that are null for every value the worker decides
 */
export const readClaimSettings = (
  db: DatabaseSync,
  finding: TierFacts,
  { escalated, privateAccess }: ClaimFacts,
): TierSettings => {
  const { models, webHosts } = readCheckSettings(db)
  const tier = tierOf(finding)
  const { model, effort } = escalated ? models.escalation : resolveModelChoice(models.choices, tier)

  return { tier, settings: { model, effort, webHosts: claimHosts(webHosts, privateAccess) } }
}
