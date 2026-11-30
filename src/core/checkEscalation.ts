import type { RunSetting } from '#core/checkRunSettings.ts'
import {
  isLowerEffort,
  namesOpus,
  namesOtherThanOpus,
  type ClaudeEffort,
} from '#core/claudeModel.ts'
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
 * Returns whether the escalation pair is another model for a check sieb ran on another one than Opus.
 * @param {EscalationPair} pair - Escalation pair
 * @param {EscalationFacts} facts - Confirmed settings of the check
 * @returns {boolean} - False for Opus and for the very pair the check ran with
 */
const ranOnOtherModel = (pair: EscalationPair, { model, effort }: EscalationFacts): boolean =>
  model.value !== null &&
  namesOtherThanOpus(model.value) &&
  (model.value !== pair.model || effort.value !== pair.effort)

/**
 * Returns whether the escalation pair is more effort for a check sieb ran on Opus.
 * @param {EscalationPair} pair - Escalation pair
 * @param {EscalationFacts} facts - Confirmed settings of the check
 * @returns {boolean} - True when both run on Opus and sieb's settings chose a lower effort
 */
const ranOpusOnLowerEffort = (pair: EscalationPair, { model, effort }: EscalationFacts): boolean =>
  model.value !== null &&
  namesOpus(model.value) &&
  namesOpus(pair.model) &&
  effort.source === 'sieb' &&
  effort.value !== null &&
  isLowerEffort(effort.value, pair.effort)

/**
 * Returns whether a done check is repeated with the escalation pair: its proposal is unsure, and
 * the worker confirmed that it ran on another model than Opus, or on Opus with less effort than a
 * pair on Opus. Only values sieb's settings chose count. A worker can only confirm them or fail to,
 * so no report makes sieb escalate a check it would not.
 * @param {EscalationSetting} setting - Escalation setting
 * @param {EscalationFacts} facts - Settings of the check and its proposal
 * @returns {boolean} - True when the check is escalated
 */
export const needsEscalation = (setting: EscalationSetting, facts: EscalationFacts): boolean =>
  setting.enabled &&
  facts.confirmed &&
  facts.model.source === 'sieb' &&
  (ranOnOtherModel(setting, facts) || ranOpusOnLowerEffort(setting, facts)) &&
  isUnsureProposal(facts.verdict, facts.confidence)
