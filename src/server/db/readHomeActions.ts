import type { DatabaseSync } from 'node:sqlite'

import { MAX_HOME_ACTIONS, type HomeAction } from '#core/homeApiTypes.ts'
import { isStandingPlan } from '#core/openWork.ts'
import { PATCH_VERDICTS } from '#core/patchAction.ts'
import { resolveTriage } from '#core/triage.ts'
import { listDecisions } from '#server/db/decisionRepository.ts'
import { listOpenFindings } from '#server/db/findingRepository.ts'

interface ActionRow {
  decision_id: number
  action: string
}

const ACCEPTED_ACTIONS = `
  SELECT target.value AS decision_id, json_extract(p.fix, '$.action') AS action
  FROM decision_proposals p, json_each(p.decision_ids) target
  WHERE p.state = 'accepted'
    AND p.verdict IN (${PATCH_VERDICTS.map((verdict) => `'${verdict}'`).join(', ')})
    AND json_extract(p.fix, '$.action') IS NOT NULL
  ORDER BY p.id`

/**
 * Reads the patch actions of the fixes that are planned, also past their date, for open findings:
 * the action of the newest accepted proposal per decision. Decisions waiting for upstream and
 * decisions without such a proposal are left out.
 * @param {DatabaseSync} db - Open database
 * @param {Date} now - Current time
 * @param {number} limit - Most actions to answer
 * @returns {HomeAction[]} - Actions, newest decisions first
 */
export const readHomeActions = (
  db: DatabaseSync,
  now: Date,
  limit: number = MAX_HOME_ACTIONS,
): HomeAction[] => {
  const triage = resolveTriage(listOpenFindings(db), listDecisions(db), now)
  const rows = db.prepare(ACCEPTED_ACTIONS).all() as unknown as ActionRow[]
  const actions = new Map(rows.map((row) => [row.decision_id, row.action]))

  return [...triage.byDecision.values()]
    .filter(
      ({ decision, effective, openFindings }) =>
        openFindings.length > 0 &&
        !decision.upstreamPending &&
        isStandingPlan(decision, effective) &&
        actions.has(decision.id),
    )
    .map(({ decision }) => ({ decisionId: decision.id, action: actions.get(decision.id)! }))
    .sort((a, b) => b.decisionId - a.decisionId)
    .slice(0, limit)
}
