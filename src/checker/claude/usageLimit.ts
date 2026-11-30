import { capText } from '#core/checkLimits.ts'
import type { ReportedLimit } from '#core/usageLimit.ts'
import type { ClaudeOutput } from '#checker/claude/claudeOutput.ts'
import {
  isOverloadedText,
  isRequestText,
  LIMIT_LIKE,
  NEEDS_PERSON,
  planLimitOf,
} from '#checker/claude/limitPatterns.ts'
import { parseResetTime } from '#checker/claude/resetTime.ts'
import { printable } from '#checker/safeText.ts'

// typed kind Claude Code 2.1.326 gives a refusal by a plan limit or a spend cap
const USAGE_LIMIT_ERROR = 'usage_limit_reached'

const RATE_LIMIT_STATUS = 429
const OVERLOADED_STATUS = 529
const RAW_ERROR_LENGTH = 500

/**
 * Returns the limit a refusal names, without one that only a person lifts and without a refusal of
 * the request itself.
 * @param {string} text - Error text of Claude Code
 * @param {ReportedLimit['kind']} fallback - Limit of a text that names none
 * @param {Date} now - Current time
 * @returns {ReportedLimit | null} - Limit, null for exhausted credits, spend caps, switched off access and a request that is too large
 */
const namedLimit = (
  text: string,
  fallback: ReportedLimit['kind'],
  now: Date,
): ReportedLimit | null => {
  if (isRequestText(text)) {
    return null
  }

  const kind = planLimitOf(text) ?? fallback
  const resetsAt = parseResetTime(text, kind, now)

  return resetsAt === null && NEEDS_PERSON.test(text) ? null : { kind, resetsAt }
}

/**
 * Returns the limit that ended a Claude run. Only the error result of the CLI counts, its text is
 * written by the CLI or the API. The text of a successful run is Claude's reply and never read.
 * @param {ClaudeOutput} output - Parsed output
 * @param {Date} now - Current time
 * @returns {ReportedLimit | null} - Limit, null for a success and for any other error
 */
export const recognizeLimit = (output: ClaudeOutput, now: Date): ReportedLimit | null => {
  if (!output.isError || output.subtype !== 'success') {
    return null
  }

  const { apiError, apiStatus } = output

  if (apiError !== null) {
    return apiError === USAGE_LIMIT_ERROR ? namedLimit(output.errorText, 'usage', now) : null
  }

  if (apiStatus === RATE_LIMIT_STATUS) {
    return namedLimit(output.errorText, 'rate_limit', now)
  }

  if (
    apiStatus === OVERLOADED_STATUS ||
    (apiStatus === null && isOverloadedText(output.errorText))
  ) {
    return { kind: 'overloaded', resetsAt: null }
  }

  return apiStatus === null && planLimitOf(output.errorText) !== null
    ? namedLimit(output.errorText, 'usage', now)
    : null
}

/**
 * Builds the line that keeps the raw error of a run a limit ended, or that looks like one, so the
 * patterns can be compared with what Claude Code really writes.
 * @param {number} checkId - Check id
 * @param {ClaudeOutput | null} output - Parsed output, null without a JSON result
 * @param {string} stderr - Captured stderr, read without a JSON result
 * @param {ReportedLimit | null} limit - Recognised limit
 * @returns {string | null} - Line without control characters, null for a success and other errors
 */
export const limitLogLine = (
  checkId: number,
  output: ClaudeOutput | null,
  stderr: string,
  limit: ReportedLimit | null,
): string | null => {
  const text = output === null ? stderr.slice(-RAW_ERROR_LENGTH) : output.errorText
  const failed = output === null || output.isError
  const close =
    LIMIT_LIKE.test(text) ||
    output?.apiStatus === RATE_LIMIT_STATUS ||
    output?.apiStatus === OVERLOADED_STATUS ||
    output?.apiError === USAGE_LIMIT_ERROR

  if (!failed || (limit === null && !close)) {
    return null
  }

  const verdict =
    limit === null
      ? 'error resembles a Claude limit, not recognised'
      : `Claude limit ${limit.kind}, resets ${limit.resetsAt ?? 'at an unknown time'}`
  const raw = {
    subtype: output?.subtype ?? null,
    api_error: output?.apiError ?? null,
    api_error_status: output?.apiStatus ?? null,
    api_error_type: output?.apiErrorType ?? null,
    text: capText(printable(text.trim()), RAW_ERROR_LENGTH),
  }

  return `[sieb-checker] check ${checkId}: ${verdict}, raw error ${printable(JSON.stringify(raw))}`
}
