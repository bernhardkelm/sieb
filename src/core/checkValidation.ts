import type { ValidationIssue } from '#core/errorApiTypes.ts'
import { CHECK_PHASES, type CheckPhase } from '#core/check.ts'
import { readAttempt } from '#core/checkAttemptValidation.ts'
import type { CheckCreateRequest } from '#core/checkQueueing.ts'
import type { WorkerHeartbeat, WorkerResult } from '#core/workerProtocol.ts'
import {
  capText,
  MAX_CHECK_DURATION_MS,
  MAX_CHECK_ERROR_LENGTH,
  MAX_CHECK_FINDINGS,
  MAX_CHECK_REPLY_LENGTH,
} from '#core/checkLimits.ts'
import { readRunSettings } from '#core/checkRunSettingsValidation.ts'
import { readCheckUsage } from '#core/checkUsageValidation.ts'
import { readCheckedSource } from '#core/checkedSourceValidation.ts'
import { readPulledDigests } from '#core/pulledDigestValidation.ts'
import { readReportedLimit } from '#core/usageLimitValidation.ts'
import type { Validation } from '#core/validation.ts'

const RESULT_STATUSES = [
  'done',
  'failed',
  'limited',
  'released',
] as const satisfies readonly WorkerResult['status'][]

/**
 * Validates the body of POST /api/checks: 1 to MAX_CHECK_FINDINGS positive integer ids, repeated
 * ids collapse into the first, and an optional boolean force.
 * @param {Record<string, unknown>} raw - Parsed request body
 * @returns {Validation<CheckCreateRequest>} - Distinct ids in request order, or the errors
 */
export const validateCheckCreate = (
  raw: Record<string, unknown>,
): Validation<CheckCreateRequest> => {
  const ids = raw.findingIds

  if (ids === undefined) {
    return { ok: false, errors: [{ field: 'findingIds', code: 'required' }] }
  }

  if (!Array.isArray(ids) || !ids.every((id) => Number.isSafeInteger(id) && id > 0)) {
    return { ok: false, errors: [{ field: 'findingIds', code: 'invalid' }] }
  }

  const findingIds = [...new Set(ids as number[])]

  if (findingIds.length === 0) {
    return { ok: false, errors: [{ field: 'findingIds', code: 'required' }] }
  }

  if (findingIds.length > MAX_CHECK_FINDINGS) {
    return { ok: false, errors: [{ field: 'findingIds', code: 'too_many' }] }
  }

  if (raw.force !== undefined && typeof raw.force !== 'boolean') {
    return { ok: false, errors: [{ field: 'force', code: 'invalid' }] }
  }

  return { ok: true, value: { findingIds, force: raw.force === true } }
}

/**
 * Validates the body of a worker heartbeat.
 * @param {Record<string, unknown>} raw - Parsed request body
 * @returns {Validation<WorkerHeartbeat>} - Phase and attempt, or the errors
 */
export const validateHeartbeat = (raw: Record<string, unknown>): Validation<WorkerHeartbeat> => {
  const errors: ValidationIssue[] = []

  if (!(CHECK_PHASES as readonly unknown[]).includes(raw.phase)) {
    errors.push({ field: 'phase', code: raw.phase === undefined ? 'required' : 'invalid' })
  }

  const attempt = readAttempt(raw.attempt, errors)

  return errors.length > 0
    ? { ok: false, errors }
    : { ok: true, value: { phase: raw.phase as CheckPhase, attempt } }
}

/**
 * Reads an optional text of a worker result: null, or a string cut to max characters, blank
 * text counting as null.
 * @param {unknown} value - Raw value
 * @param {string} field - Field name for the error
 * @param {number} max - Longest kept text
 * @param {ValidationIssue[]} errors - Collected errors, appended to
 * @returns {string | null} - Text, null when absent or invalid
 */
const readOptionalText = (
  value: unknown,
  field: string,
  max: number,
  errors: ValidationIssue[],
): string | null => {
  if (value === undefined || value === null) {
    return null
  }

  if (typeof value !== 'string') {
    errors.push({ field, code: 'invalid' })
    return null
  }

  return value.trim() === '' ? null : capText(value.trim(), max)
}

/**
 * Validates the body of a worker result. Error, reply, duration and usage are cut to their limits
 * instead of refused, so an overlong reply never leaves the check running until it times out. A source and
 * a settings report are kept only when present, a limit only with the status limited.
 * @param {Record<string, unknown>} raw - Parsed request body
 * @returns {Validation<WorkerResult>} - Result, or the errors
 */
export const validateWorkerResult = (raw: Record<string, unknown>): Validation<WorkerResult> => {
  const errors: ValidationIssue[] = []
  const status = RESULT_STATUSES.find((known) => known === raw.status) ?? null
  const error = readOptionalText(raw.error, 'error', MAX_CHECK_ERROR_LENGTH, errors)
  const reply = readOptionalText(raw.reply, 'reply', MAX_CHECK_REPLY_LENGTH, errors)
  const usage = readCheckUsage(raw.usage, errors)
  const pulled = readPulledDigests(raw, errors)
  const source = readCheckedSource(raw.source, errors)
  const settings = readRunSettings(raw.settings, errors)
  const attempt = readAttempt(raw.attempt, errors)
  const durationMs = raw.durationMs

  if (status === null) {
    errors.push({ field: 'status', code: raw.status === undefined ? 'required' : 'invalid' })
  }

  if (!Number.isSafeInteger(durationMs) || (durationMs as number) < 0) {
    errors.push({ field: 'durationMs', code: durationMs === undefined ? 'required' : 'invalid' })
  }

  if (errors.length > 0 || status === null) {
    return { ok: false, errors }
  }

  return {
    ok: true,
    value: {
      status,
      error:
        status === 'failed' ? (error ?? 'The worker reported a failure without a reason.') : null,
      durationMs: Math.min(durationMs as number, MAX_CHECK_DURATION_MS),
      usage,
      reply,
      ...pulled,
      ...(source === undefined ? {} : { source }),
      ...(settings === undefined ? {} : { settings }),
      ...(status === 'limited' ? { limit: readReportedLimit(raw.limit) } : {}),
      attempt,
    },
  }
}
