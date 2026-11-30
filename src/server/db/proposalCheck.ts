import type { CheckTier } from '#core/checkTier.ts'
import type { ProposalCheck, ProposalCheckRun } from '#core/proposalRecord.ts'
import type { StoredRunSettings } from '#server/db/checkRunSettings.ts'

/** What a proposal shows of the check that filed it */
interface CheckFacts {
  settings: StoredRunSettings | null
  tier: CheckTier | null
  escalatedFrom: number | null
  escalatedTo: number | null
}

/** JSON of CheckFacts for the proposal p, NULL without a stored check */
export const CHECK_FACTS_SQL = `(SELECT json_object('settings', json(c.run_settings),
    'tier', c.tier, 'escalatedFrom', c.escalated_from,
    'escalatedTo', (SELECT e.id FROM checks e WHERE e.escalated_from = c.id))
  FROM checks c WHERE c.id = p.check_id)`

/**
 * Returns what a check ran with.
 * @param {CheckFacts} facts - Facts of the check
 * @returns {ProposalCheckRun | null} - Requested values and tier, null when not recorded
 */
const runOf = ({ settings, tier }: CheckFacts): ProposalCheckRun | null =>
  settings === null ? null : { tier, model: settings.model.value, effort: settings.effort.value }

/**
 * Returns the Auto-check that filed a proposal.
 * @param {number | null} id - Check number, null for another client
 * @param {string | null} json - CheckFacts, null once the check was deleted
 * @returns {ProposalCheck | null} - Check, null for another client
 */
export const proposalCheckOf = (id: number | null, json: string | null): ProposalCheck | null => {
  if (id === null) {
    return null
  }

  const facts = json === null ? null : (JSON.parse(json) as CheckFacts)

  return {
    id,
    stored: facts !== null,
    run: facts === null ? null : runOf(facts),
    escalatedFrom: facts?.escalatedFrom ?? null,
    escalatedTo: facts?.escalatedTo ?? null,
  }
}
