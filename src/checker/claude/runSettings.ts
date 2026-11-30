import type { WorkerClaim } from '#core/workerProtocol.ts'
import type { ReportedRunSettings } from '#core/checkRunSettings.ts'
import type { CheckerConfig } from '#checker/checkerConfig.ts'

/**
 * Returns what a check runs with: each value of the claim, else the one of the worker's
 * environment. An empty host list of the claim counts as set and allows no host.
 * @param {WorkerClaim} claim - Validated claim
 * @param {Pick<CheckerConfig, 'model' | 'effort' | 'webDomains'>} config - Values of the environment
 * @returns {ReportedRunSettings} - Values with who decided each
 */
export const runSettingsOf = (
  claim: WorkerClaim,
  config: Pick<CheckerConfig, 'model' | 'effort' | 'webDomains'>,
): ReportedRunSettings => {
  const { model = null, effort = null, webHosts = null } = claim.settings ?? {}

  return {
    model:
      model === null ? { value: config.model, source: 'worker' } : { value: model, source: 'sieb' },
    effort:
      effort === null
        ? { value: config.effort, source: 'worker' }
        : { value: effort, source: 'sieb' },
    webHosts:
      webHosts === null
        ? { hosts: config.webDomains, source: 'worker' }
        : { hosts: webHosts, source: 'sieb' },
  }
}
