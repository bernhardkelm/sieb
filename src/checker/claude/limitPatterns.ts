import type { UsageLimit } from '#core/usageLimit.ts'

const LIMIT_NAME = String.raw`((?:weekly )?(?:opus|sonnet|fable)|session|5-hour|five-hour|weekly|7-day|usage)(?: usage)?`

// anchored at the start, so a limit that the text only quotes is none
const PLAN_LIMIT_TEXTS = [
  new RegExp(String.raw`^you['’]ve (?:hit|reached) your (?:${LIMIT_NAME} )?limit\b`, 'iu'),
  new RegExp(String.raw`^(?:claude ai )?${LIMIT_NAME} limit reached\b`, 'iu'),
]

const NAMED_LIMITS: readonly [RegExp, UsageLimit][] = [
  [/opus/iu, 'opus'],
  [/sonnet/iu, 'sonnet'],
  [/fable/iu, 'fable'],
  [/session|hour/iu, 'session'],
  [/week|day/iu, 'weekly'],
]

const OVERLOADED_TEXTS = [
  /^API Error: Repeated 529 Overloaded errors\b/u,
  /^(?:Opus|Sonnet|Fable|Haiku) is experiencing high load\b/u,
]

/** Money and permission errors, a person has to act unless the text names a reset time */
export const NEEDS_PERSON =
  /\bspend|\bbudget|\bcredits?\b|\bdisabled\b|seat type|set to \$0|\bsupport\b|(?:contact|ask) your admin/iu

/** Refusals of the request itself, such as its context or input size, waiting does not help */
const REQUEST_TEXTS = [
  /\blong[- ]context\b/iu,
  /\b1M[- ](?:token )?context\b/iu,
  /\bcontext (?:window|length|size|limit)\b/iu,
  /\b(?:input|request|prompt) tokens\b/iu,
  /\b(?:input|prompt|request|message|image|document)s? (?:(?:is|are|was|were) )?too (?:long|large|big)\b/iu,
  /\b(?:reduce|shorten) (?:the|your) (?:prompt|input|context|message|request)/iu,
  /\b(?:input|prompt|request|payload) (?:size|length)\b/iu,
]

/** Rates that pass with time, their text also advises a shorter prompt */
const PASSING_RATES = /\b(?:output tokens|requests) per (?:second|minute|hour|day)\b/iu

/** Errors worth a log line when they are not recognised as a limit */
export const LIMIT_LIKE =
  /\blimit|\bquota|overload|\bcapacity|too many requests|\bcredits?\b|\bresets?\b|\b(?:429|529)\b/iu

/**
 * Returns the plan limit an error text of Claude Code starts with.
 * @param {string} text - Error text
 * @returns {UsageLimit | null} - Limit, usage for one without a known name, null when it starts with none
 */
export const planLimitOf = (text: string): UsageLimit | null => {
  const match = PLAN_LIMIT_TEXTS.map((pattern) => pattern.exec(text)).find(Boolean)

  if (!match) {
    return null
  }

  const name = match[1] ?? ''

  return NAMED_LIMITS.find(([pattern]) => pattern.test(name))?.[1] ?? 'usage'
}

/**
 * Returns whether an error text of Claude Code says the API is overloaded.
 * @param {string} text - Error text
 * @returns {boolean} - True for the texts Claude Code writes after its own retries
 */
export const isOverloadedText = (text: string): boolean =>
  OVERLOADED_TEXTS.some((pattern) => pattern.test(text))

/**
 * Returns whether an error text of Claude Code refuses the request itself. A text that starts like
 * a plan limit, or names a rate of requests or output tokens, is a limit whatever it goes on to say.
 * @param {string} text - Error text
 * @returns {boolean} - True for a refusal that a later try meets again
 */
export const isRequestText = (text: string): boolean =>
  planLimitOf(text) === null &&
  !PASSING_RATES.test(text) &&
  REQUEST_TEXTS.some((pattern) => pattern.test(text))
