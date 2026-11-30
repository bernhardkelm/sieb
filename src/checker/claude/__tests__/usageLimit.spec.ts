// @vitest-environment node
import { describe, expect, it } from 'vitest'

import type { ReportedLimit } from '#core/usageLimit.ts'
import { parseClaudeOutput, type ClaudeOutput } from '#checker/claude/claudeOutput.ts'
import { limitLogLine, recognizeLimit } from '#checker/claude/usageLimit.ts'

const NOW = new Date('2026-06-03T12:20:00.000Z')
const RESET = '2026-06-03T15:00:00.000Z'

/**
 * Parses an error result in the shape Claude Code 2.1.326 writes.
 * @param {string} result - Error text
 * @param {Record<string, unknown>} fields - Fields to add or replace
 * @returns {ClaudeOutput} - Parsed output
 */
const errorResult = (result: string, fields: Record<string, unknown> = {}): ClaudeOutput =>
  parseClaudeOutput(
    JSON.stringify({ type: 'result', subtype: 'success', is_error: true, result, ...fields }),
  )!

const PLAN = { api_error: 'usage_limit_reached', api_error_status: 429 }

const LIMITS: [string, Record<string, unknown>, ReportedLimit][] = [
  ["You've hit your 5-hour limit · resets 3pm (UTC)", PLAN, { kind: 'session', resetsAt: RESET }],
  [
    "You've hit your session limit · resets 3pm (UTC) · progress saved",
    PLAN,
    { kind: 'session', resetsAt: RESET },
  ],
  [
    "You've reached your weekly limit · resets Jun 8, 9am (UTC)",
    PLAN,
    { kind: 'weekly', resetsAt: '2026-06-08T09:00:00.000Z' },
  ],
  ["You've hit your Opus limit · resets 3pm (UTC)", PLAN, { kind: 'opus', resetsAt: RESET }],
  ['You’ve hit your Sonnet limit', PLAN, { kind: 'sonnet', resetsAt: null }],
  [
    "You've hit your Fable limit. /model to switch models.",
    PLAN,
    { kind: 'fable', resetsAt: null },
  ],
  ["You've hit your limit · resets later", PLAN, { kind: 'usage', resetsAt: null }],
  ['A wording nobody has seen yet', PLAN, { kind: 'usage', resetsAt: null }],
  ["You're out of usage credits · resets 3pm (UTC)", PLAN, { kind: 'usage', resetsAt: RESET }],
  [
    "You've hit your monthly spend limit · your session limit resets 3pm (UTC)",
    PLAN,
    { kind: 'usage', resetsAt: RESET },
  ],
  [
    'API Error: Request rejected (429) · this may be a temporary capacity issue.',
    { api_error_status: 429, api_error_type: 'rate_limit_error' },
    { kind: 'rate_limit', resetsAt: null },
  ],
  [
    'API Error: Server is temporarily limiting requests (not your usage limit)',
    { api_error_status: 429 },
    { kind: 'rate_limit', resetsAt: null },
  ],
  [
    'API Error: This request would exceed your rate limit of 50 requests per minute',
    { api_error_status: 429 },
    { kind: 'rate_limit', resetsAt: null },
  ],
  [
    'API Error: This request would exceed your rate limit of 8,000 output tokens per minute. Please reduce the prompt length or the maximum tokens requested, or try again later.',
    { api_error_status: 429 },
    { kind: 'rate_limit', resetsAt: null },
  ],
  [
    "You've hit your weekly limit · resets 3pm (UTC) · long context was used",
    PLAN,
    { kind: 'weekly', resetsAt: RESET },
  ],
  ['API Error: 529 Overloaded.', { api_error_status: 529 }, { kind: 'overloaded', resetsAt: null }],
  [
    'API Error: Repeated 529 Overloaded errors. The API is at capacity.',
    { api_error_status: null },
    { kind: 'overloaded', resetsAt: null },
  ],
  ["You've hit your weekly limit · resets 3pm (UTC)", {}, { kind: 'weekly', resetsAt: RESET }],
  ['Claude AI usage limit reached|1780498800', {}, { kind: 'usage', resetsAt: RESET }],
]

// refusals of the request itself, a later try meets them again
const REQUEST_REFUSALS: [string, Record<string, unknown>][] = [
  [
    'API Error: Extra usage is required for long context requests.',
    { api_error_status: 429, api_error_type: 'rate_limit_error' },
  ],
  ['The long context beta is not yet available for this subscription.', { api_error_status: 429 }],
  ['Extra usage is required for 1M context', PLAN],
  [
    'API Error: Request rejected (429) · This request would exceed your organization rate limit of 30,000 input tokens per minute',
    { api_error_status: 429 },
  ],
  [
    'Number of request tokens has exceeded your per-minute rate limit. Please reduce the prompt length or try again later.',
    { api_error_status: 429 },
  ],
  ['API Error: prompt is too long: 210000 tokens > 200000 maximum', { api_error_status: 429 }],
  ['API Error: Request too large', { api_error_status: 429 }],
  ['API Error: The input exceeds the context window', { api_error_status: 429 }],
  ['API Error: context length exceeded', { api_error_status: 429 }],
  ['API Error: request size exceeds the limit', { api_error_status: 429 }],
  ['Request too large', { api_error_status: 413 }],
]

const OTHERS: [string, Record<string, unknown>][] = [
  ...REQUEST_REFUSALS,
  ['Credit balance is too low', { api_error_status: 400 }],
  ['Credit balance too low · Add funds', { api_error_status: 429 }],
  ["You're out of usage credits", PLAN],
  ["You've hit your monthly spend limit · raise it at https://claude.ai", PLAN],
  ["You've hit your team's shared budget · ask your admin to raise it", PLAN],
  ["Your seat type doesn't include usage", PLAN],
  ['Usage is paused for your organization. For help, please contact support.', PLAN],
  ['Fable 5 requires usage credits.', { ...PLAN, api_error: 'model_requires_usage_credits' }],
  [
    'Usage credits required for 1M context',
    { ...PLAN, api_error: 'long_context_credits_required' },
  ],
  ['This service is disabled for your org', { api_error_status: 429 }],
  ['Invalid API key · Please run /login', { api_error_status: 401 }],
  ['OAuth token has expired', { api_error_status: 401 }],
  ['Your organization has disabled API key authentication', { api_error_status: 403 }],
  ['API Error: 500 Internal server error', { api_error_status: 500 }],
  ['API Error: 503 overloaded', { api_error_status: 503, api_error_type: 'overloaded_error' }],
  ["The page says: You've hit your weekly limit · resets 3pm (UTC)", {}],
  ['Context limit reached', {}],
  ["You've hit your weekly limit · resets 3pm", { subtype: 'error_during_execution' }],
  ["You've hit your weekly limit · resets 3pm", { api_error_status: 400 }],
]

describe('recognizeLimit', () => {
  it.each(LIMITS)('recognises %j %j', (text, fields, expected) => {
    expect(recognizeLimit(errorResult(text, fields), NOW)).toEqual(expected)
  })

  it.each(OTHERS)('leaves %j %j alone', (text, fields) => {
    expect(recognizeLimit(errorResult(text, fields), NOW)).toBeNull()
  })

  it('never reads the reply of a successful run', () => {
    for (const [text, fields] of LIMITS) {
      const hostile = errorResult(text, { ...fields, is_error: false })

      expect(recognizeLimit(hostile, NOW)).toBeNull()
      expect(limitLogLine(7, hostile, '', null)).toBeNull()
    }
  })
})

describe('limitLogLine', () => {
  it('keeps the raw error of a recognised limit', () => {
    const line = limitLogLine(
      7,
      errorResult("You've hit your session limit", { ...PLAN, api_error_type: 'rate_limit_error' }),
      '',
      { kind: 'session', resetsAt: RESET },
    )

    expect(line).toContain(`check 7: Claude limit session, resets ${RESET}, raw error {`)
    expect(line).toContain('"api_error":"usage_limit_reached","api_error_status":429')
    expect(line).toContain('"text":"You\'ve hit your session limit"')
  })

  it('names an error that resembles a limit, from the result, its errors or stderr', () => {
    const text = limitLogLine(7, errorResult('Plan quota exceeded\u001b[31m\nnow'), '', null)

    expect(text).toContain('error resembles a Claude limit, not recognised')
    expect(text).toContain('Plan quota exceeded [31m now')
    expect(limitLogLine(7, errorResult('odd', { api_error_status: 529 }), '', null)).not.toBeNull()
    expect(
      limitLogLine(7, errorResult('', { errors: ['Too many requests'] }), '', null),
    ).not.toBeNull()
    expect(limitLogLine(7, null, 'fatal: usage limit\n', null)).toContain('fatal: usage limit')
  })

  it('is bounded and silent for ordinary errors', () => {
    expect(
      limitLogLine(7, errorResult(`limit ${'x'.repeat(5000)}`), '', null)!.length,
    ).toBeLessThan(800)
    expect(limitLogLine(7, errorResult('Not logged in'), '', null)).toBeNull()
    expect(limitLogLine(7, null, 'boom', null)).toBeNull()
  })
})
