import type { RunSetting } from '#core/checkRunSettings.ts'
import { namesOtherThanOpus, type ClaudeEffort } from '#core/claudeModel.ts'
import {
  INCONCLUSIVE_VERDICT,
  type ProposalConfidence,
  type ProposalVerdict,
} from '#core/proposal.ts'

/** Model and effort a check with an unsure result is repeated with */
export interface EscalationPair {
  model: string
  effort: ClaudeEffort
}

export interface EscalationSetting extends EscalationPair {
  enabled: boolean
}

/** What a done check ran with and what its proposal says */
export interface EscalationFacts {
  confirmed: boolean // the worker reported the settings and they agree with the claim
  model: RunSetting<string>
  effort: RunSetting<ClaudeEffort>
  verdict: ProposalVerdict
  confidence: ProposalConfidence
}

/**
 * Returns whether a proposal leaves the question open: inconclusive, or of low confidence.
 * @param {ProposalVerdict} verdict - Verdict
 * @param {ProposalConfidence | null} confidence - Confidence
 * @returns {boolean} - True for an unsure proposal
 */
export const isUnsureProposal = (
  verdict: ProposalVerdict,
  confidence: ProposalConfidence | null,
): boolean => verdict === INCONCLUSIVE_VERDICT || confidence === 'low'

/**
 * Returns whether a done check is repeated with the escalation pair: its proposal is unsure, and
 * the worker confirmed a model other than Opus that sieb's settings chose. A worker can only
 * confirm a chosen model or fail to, so no report makes sieb escalate a check it would not.
 * @param {EscalationSetting} setting - Escalation setting
 * @param {EscalationFacts} facts - Settings of the check and its proposal
 * @returns {boolean} - True when the check is escalated
 */
export const needsEscalation = (setting: EscalationSetting, facts: EscalationFacts): boolean => {
  const { model, effort } = facts

  return (
    setting.enabled &&
    facts.confirmed &&
    model.source === 'sieb' &&
    model.value !== null &&
    namesOtherThanOpus(model.value) &&
    (model.value !== setting.model || effort.value !== setting.effort) &&
    isUnsureProposal(facts.verdict, facts.confidence)
  )
}
