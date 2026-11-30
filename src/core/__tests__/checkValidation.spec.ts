import { describe, expect, it } from 'vitest'

import {
  MAX_CHECK_DURATION_MS,
  MAX_RUN_COST_USD,
  MAX_RUN_TOKENS,
  MAX_RUN_TURNS,
} from '#core/checkLimits.ts'
import {
  validateCheckCreate,
  validateHeartbeat,
  validateWorkerResult,
} from '#core/checkValidation.ts'

const RESULT = {
  status: 'done',
  error: null,
  durationMs: 1000,
  usage: null,
  reply: null,
  attempt: 1,
}
const INVALID_ATTEMPTS = [null, -1, 1.5, '1', Number.NaN, 2 ** 53, [1], {}, true]

describe('validateCheckCreate', () => {
  it('keeps distinct ids in request order', () => {
    expect(validateCheckCreate({ findingIds: [3, 1, 3] })).toEqual({
      ok: true,
      value: { findingIds: [3, 1], force: false },
    })
  })

  it('reads an optional boolean force', () => {
    expect(validateCheckCreate({ findingIds: [1], force: true })).toEqual({
      ok: true,
      value: { findingIds: [1], force: true },
    })
    expect(validateCheckCreate({ findingIds: [1], force: 'yes' })).toEqual({
      ok: false,
      errors: [{ field: 'force', code: 'invalid' }],
    })
  })

  it('names missing, invalid and too many ids', () => {
    expect(validateCheckCreate({})).toMatchObject({ errors: [{ code: 'required' }] })
    expect(validateCheckCreate({ findingIds: [] })).toMatchObject({
      errors: [{ code: 'required' }],
    })
    expect(validateCheckCreate({ findingIds: [1.5] })).toMatchObject({
      errors: [{ code: 'invalid' }],
    })
    expect(
      validateCheckCreate({ findingIds: Array.from({ length: 101 }, (_, i) => i + 1) }),
    ).toMatchObject({ errors: [{ code: 'too_many' }] })
  })
})

describe('validateHeartbeat', () => {
  it('accepts the known phases only', () => {
    expect(validateHeartbeat({ phase: 'reporting', attempt: 2 })).toEqual({
      ok: true,
      value: { phase: 'reporting', attempt: 2 },
    })
    expect(validateHeartbeat({ attempt: 2 })).toEqual({
      ok: false,
      errors: [{ field: 'phase', code: 'required' }],
    })
    expect(validateHeartbeat({ phase: 'idle', attempt: 2 })).toEqual({
      ok: false,
      errors: [{ field: 'phase', code: 'invalid' }],
    })
  })

  it('needs the attempt, an integer from 0', () => {
    expect(validateHeartbeat({ phase: 'preparing', attempt: 0 })).toMatchObject({ ok: true })
    expect(validateHeartbeat({ phase: 'preparing' })).toEqual({
      ok: false,
      errors: [{ field: 'attempt', code: 'required' }],
    })
    expect(validateHeartbeat({ phase: 'idle' })).toMatchObject({
      errors: [{ field: 'phase' }, { field: 'attempt' }],
    })
    for (const attempt of INVALID_ATTEMPTS) {
      expect(validateHeartbeat({ phase: 'preparing', attempt })).toEqual({
        ok: false,
        errors: [{ field: 'attempt', code: 'invalid' }],
      })
    }
  })
})

describe('validateWorkerResult', () => {
  it('caps the reply at 4000 and the error at 500 characters', () => {
    const result = validateWorkerResult({
      ...RESULT,
      status: 'failed',
      error: 'e'.repeat(600),
      reply: 'r'.repeat(5000),
    })

    expect(result.ok && result.value.reply?.length).toBe(4000)
    expect(result.ok && result.value.error?.length).toBe(500)
  })

  it('drops the error of a done result and names a failure without reason', () => {
    expect(validateWorkerResult({ ...RESULT, error: 'ignored' })).toMatchObject({
      value: { error: null },
    })
    expect(validateWorkerResult({ ...RESULT, status: 'failed' })).toMatchObject({
      value: { error: 'The worker reported a failure without a reason.' },
    })
  })

  it('reads the usage and refuses malformed counts', () => {
    const usage = {
      inputTokens: 1,
      outputTokens: 2,
      cacheReadTokens: 3,
      cacheCreationTokens: 4,
      costUsd: null,
      turns: 5,
      extra: 'dropped',
    }

    const { extra: _extra, ...known } = usage
    const result = validateWorkerResult({ ...RESULT, usage })

    expect(result.ok && result.value.usage).toEqual(known)
    expect(validateWorkerResult({ ...RESULT, usage: { ...usage, turns: -1 } })).toMatchObject({
      errors: [{ field: 'usage.turns' }],
    })
    expect(validateWorkerResult({ ...RESULT, usage: { ...usage, costUsd: 'free' } })).toMatchObject(
      { errors: [{ field: 'usage.costUsd' }] },
    )
  })

  it('reads, cleans and caps the models of a usage and accepts none', () => {
    const usage = {
      inputTokens: 1,
      outputTokens: 2,
      cacheReadTokens: 3,
      cacheCreationTokens: 4,
      costUsd: null,
      turns: 5,
    }
    const models = ['opus', 'opus', 'bad id', 7, 'x'.repeat(101), ...'abcdefghij'.split('')]
    const result = validateWorkerResult({ ...RESULT, usage: { ...usage, models } })

    expect(result.ok && result.value.usage?.models).toEqual([
      'opus',
      'a',
      'b',
      'c',
      'd',
      'e',
      'f',
      'g',
    ])
    expect(validateWorkerResult({ ...RESULT, usage })).toMatchObject({ value: { usage } })
    expect(validateWorkerResult({ ...RESULT, usage: { ...usage, models: 'opus' } })).toMatchObject({
      ok: true,
    })
  })

  it('cuts the duration and the usage to their caps', () => {
    const huge = Number.MAX_SAFE_INTEGER
    const usage = {
      inputTokens: huge,
      outputTokens: huge,
      cacheReadTokens: huge,
      cacheCreationTokens: huge,
      costUsd: Number.MAX_VALUE,
      turns: huge,
    }

    expect(validateWorkerResult({ ...RESULT, durationMs: huge, usage })).toMatchObject({
      value: {
        durationMs: MAX_CHECK_DURATION_MS,
        usage: {
          inputTokens: MAX_RUN_TOKENS,
          outputTokens: MAX_RUN_TOKENS,
          cacheReadTokens: MAX_RUN_TOKENS,
          cacheCreationTokens: MAX_RUN_TOKENS,
          costUsd: MAX_RUN_COST_USD,
          turns: MAX_RUN_TURNS,
        },
      },
    })
    expect(validateWorkerResult({ ...RESULT, durationMs: 2 ** 60 })).toMatchObject({
      errors: [{ field: 'durationMs', code: 'invalid' }],
    })
  })

  it('needs a status and a duration', () => {
    expect(validateWorkerResult({ durationMs: 1, attempt: 1 })).toEqual({
      ok: false,
      errors: [{ field: 'status', code: 'required' }],
    })
    expect(validateWorkerResult({ status: 'done', attempt: 1 })).toEqual({
      ok: false,
      errors: [{ field: 'durationMs', code: 'required' }],
    })
    expect(validateWorkerResult({ ...RESULT, status: 'returned' })).toEqual({
      ok: false,
      errors: [{ field: 'status', code: 'invalid' }],
    })
  })

  it('needs a valid attempt and never drops one', () => {
    const { attempt: _attempt, ...without } = RESULT

    expect(validateWorkerResult({ ...RESULT, attempt: 0 })).toMatchObject({ value: { attempt: 0 } })
    expect(validateWorkerResult({ ...RESULT, attempt: 7 })).toMatchObject({ value: { attempt: 7 } })
    expect(validateWorkerResult(without)).toEqual({
      ok: false,
      errors: [{ field: 'attempt', code: 'required' }],
    })
    for (const attempt of INVALID_ATTEMPTS) {
      expect(validateWorkerResult({ ...RESULT, attempt })).toEqual({
        ok: false,
        errors: [{ field: 'attempt', code: 'invalid' }],
      })
    }
  })

  it('accepts a released result, without an error or a limit', () => {
    const result = validateWorkerResult({
      ...RESULT,
      status: 'released',
      error: 'the worker stopped',
      limit: { kind: 'session', resetsAt: null },
    })

    expect(result).toMatchObject({ ok: true, value: { status: 'released', error: null } })
    expect(result.ok && 'limit' in result.value).toBe(false)
  })

  it('reads an optional pulled digest and refuses other text', () => {
    const digest = `sha256:${'d'.repeat(64)}`

    expect(validateWorkerResult(RESULT)).toMatchObject({ value: { pulledDigest: null } })
    expect(validateWorkerResult({ ...RESULT, pulledDigest: digest })).toMatchObject({
      value: { pulledDigest: digest },
    })
    expect(validateWorkerResult({ ...RESULT, pulledDigest: 'latest' })).toMatchObject({
      errors: [{ field: 'pulledDigest', code: 'invalid' }],
    })
  })

  it('reads pulledDigests distinct and cut to three, and from pulledDigest of an older worker', () => {
    const [c, d, e, f] = ['c', 'd', 'e', 'f'].map((hex) => `sha256:${hex.repeat(64)}`)

    expect(validateWorkerResult(RESULT)).toMatchObject({ value: { pulledDigests: [] } })
    expect(validateWorkerResult({ ...RESULT, pulledDigest: c })).toMatchObject({
      value: { pulledDigest: c, pulledDigests: [c] },
    })
    expect(
      validateWorkerResult({ ...RESULT, pulledDigest: c, pulledDigests: [c, d, d, e, f] }),
    ).toMatchObject({ value: { pulledDigest: c, pulledDigests: [c, d, e] } })
    expect(validateWorkerResult({ ...RESULT, pulledDigests: [d, c] })).toMatchObject({
      value: { pulledDigest: d, pulledDigests: [d, c] },
    })
    for (const pulledDigests of ['x', [c, 'latest'], [c, 42]]) {
      expect(validateWorkerResult({ ...RESULT, pulledDigests })).toMatchObject({
        errors: [{ field: 'pulledDigests', code: 'invalid' }],
      })
    }
    expect(validateWorkerResult({ ...RESULT, pulledDigest: c, pulledDigests: [d] })).toMatchObject({
      errors: [{ field: 'pulledDigests', code: 'invalid' }],
    })
  })

  it('counts reply and error in code points like the database', () => {
    const result = validateWorkerResult({ ...RESULT, reply: '😀'.repeat(4001) })

    expect(result.ok && Array.from(result.value.reply ?? '').length).toBe(4000)
  })
})
