import type { CheckUsage } from '#core/checkUsage.ts'
import type { WorkerResult } from '#core/workerProtocol.ts'
import { capText, MAX_CHECK_ERROR_LENGTH, MAX_CHECK_REPLY_LENGTH } from '#core/checkLimits.ts'
import { isPlainObject } from '#core/isPlainObject.ts'
import { readUsage } from '#checker/claude/claudeUsage.ts'
import { recognizeLimit } from '#checker/claude/usageLimit.ts'
import { errorTail } from '#checker/process/errorTail.ts'
import type { CapturedRun } from '#checker/process/runCaptured.ts'

/** What the json output of claude -p reports */
export interface ClaudeOutput {
  usage: CheckUsage | null
  reply: string | null
  isError: boolean
  subtype: string | null
  apiError: string | null // typed kind of the API error that ended the run
  apiStatus: number | null // HTTP status of that error
  apiErrorType: string | null // error type of the API body, for the log
  errorText: string // text of an error result, empty for a success
}

type ResultParts = Omit<WorkerResult, 'durationMs'>

const SUBTYPE_ERRORS: Record<string, string> = {
  error_max_turns: 'Claude reached the turn limit',
  error_max_budget_usd: 'Claude reached the budget limit',
  error_during_execution: 'Claude failed during execution',
}

/**
 * Reads a text field of the result.
 * @param {unknown} value - Raw value
 * @returns {string | null} - Text, null for anything else
 */
const textField = (value: unknown): string | null => (typeof value === 'string' ? value : null)

/**
 * Joins the errors of a result that failed during execution.
 * @param {unknown} value - Raw list
 * @returns {string} - Texts, empty without a list
 */
const errorList = (value: unknown): string =>
  Array.isArray(value) ? value.filter((entry) => typeof entry === 'string').join(' ') : ''

/**
 * Parses the stdout of claude -p --output-format json.
 * @param {string} stdout - Captured stdout
 * @returns {ClaudeOutput | null} - Usage, final reply and error flags, null when it is no result object
 */
export const parseClaudeOutput = (stdout: string): ClaudeOutput | null => {
  let parsed: unknown

  try {
    parsed = JSON.parse(stdout.trim())
  } catch {
    return null
  }

  if (!isPlainObject(parsed)) {
    return null
  }

  const text = typeof parsed.result === 'string' ? parsed.result.trim() : ''
  const isError = parsed.is_error === true

  return {
    usage: readUsage(parsed),
    reply: text ? capText(text, MAX_CHECK_REPLY_LENGTH) : null,
    isError,
    subtype: textField(parsed.subtype),
    apiError: textField(parsed.api_error),
    apiStatus: typeof parsed.api_error_status === 'number' ? parsed.api_error_status : null,
    apiErrorType: textField(parsed.api_error_type),
    errorText: isError ? text || errorList(parsed.errors) : '',
  }
}

/**
 * Returns the error text of a failed Claude run, null when the run succeeded.
 * @param {CapturedRun} run - Captured claude run
 * @param {ClaudeOutput | null} output - Parsed output
 * @param {number} timeoutSeconds - Wall-clock limit for the message
 * @returns {string | null} - Short error text
 */
const claudeError = (
  run: CapturedRun,
  output: ClaudeOutput | null,
  timeoutSeconds: number,
): string | null => {
  if (run.timedOut) {
    return `Claude timed out after ${timeoutSeconds} s`
  }

  if (run.exit.error) {
    return `Claude could not start: ${run.exit.error}`
  }

  if (output?.isError || output?.subtype?.startsWith('error')) {
    const known = output.subtype ? SUBTYPE_ERRORS[output.subtype] : undefined

    return known ?? `Claude reported an error: ${errorTail(output.reply ?? output.subtype ?? '')}`
  }

  if (run.exit.code !== 0) {
    return `Claude exited with ${run.exit.code ?? run.exit.signal}: ${errorTail(run.stderr)}`
  }

  if (run.stdoutTruncated) {
    return 'Claude wrote more output than the worker reads'
  }

  return output ? null : 'Claude returned no JSON result'
}

/**
 * Maps a finished Claude run to the result parts sieb receives.
 * @param {CapturedRun} run - Captured claude run
 * @param {ClaudeOutput | null} output - Parsed output
 * @param {number} timeoutSeconds - Wall-clock limit the run had
 * @param {Date} now - Current time, for the reset time of a limit
 * @returns {ResultParts} - Status, error, usage and reply, a limit instead of the reply
 */
export const claudeResult = (
  run: CapturedRun,
  output: ClaudeOutput | null,
  timeoutSeconds: number,
  now: Date,
): ResultParts => {
  const error = claudeError(run, output, timeoutSeconds)
  const limit =
    output === null || run.timedOut || run.exit.error ? null : recognizeLimit(output, now)

  return {
    status: limit === null ? (error === null ? 'done' : 'failed') : 'limited',
    error: error ? capText(error, MAX_CHECK_ERROR_LENGTH) : null,
    usage: output?.usage ?? null,
    reply: limit === null ? (output?.reply ?? null) : null,
    ...(limit === null ? {} : { limit }),
  }
}
