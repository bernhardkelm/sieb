import type { CheckPause, UsageLimit } from '#core/usageLimit.ts'
import { clockText } from '@/format/clockText'

const LIMIT_LABELS: Record<UsageLimit, string> = {
  session: 'Claude usage limit',
  weekly: 'Claude usage limit',
  opus: 'Claude usage limit',
  sonnet: 'Claude usage limit',
  fable: 'Claude usage limit',
  usage: 'Claude usage limit',
  rate_limit: 'Claude API rate limit',
  overloaded: 'Claude API overloaded',
}

const LIMIT_DETAILS: Record<UsageLimit, string> = {
  session: 'The 5-hour limit of the Claude plan is used up.',
  weekly: 'The weekly limit of the Claude plan is used up.',
  opus: 'The Opus limit of the Claude plan is used up.',
  sonnet: 'The Sonnet limit of the Claude plan is used up.',
  fable: 'The Fable limit of the Claude plan is used up.',
  usage: 'A usage limit of the Claude plan is used up.',
  rate_limit: 'The Claude API refused a check for its rate limit.',
  overloaded: 'The Claude API was overloaded.',
}

/**
 * Formats when the checks go on, with the day when it is not today.
 * @param {Pick<CheckPause, 'until' | 'estimated'>} pause - End of the pause
 * @param {Date} now - Current time
 * @returns {string} - Text such as "resumes 15:04" or "resumes about 15:04 (estimated)"
 */
export const resumeText = (pause: Pick<CheckPause, 'until' | 'estimated'>, now: Date): string => {
  const time = clockText(pause.until, now)

  return pause.estimated ? `resumes about ${time} (estimated)` : `resumes ${time}`
}

/**
 * Describes the pause of the checks in one line.
 * @param {CheckPause} pause - Pause
 * @param {Date} now - Current time
 * @returns {string} - Text such as "Paused: Claude usage limit, resumes 15:04"
 */
export const pauseText = (pause: CheckPause, now: Date): string =>
  `Paused: ${LIMIT_LABELS[pause.limit]}, ${resumeText(pause, now)}`

/**
 * Says what happens to the checks that run when the pause begins.
 * @param {number} running - Running checks
 * @returns {string} - Sentence with a trailing space, empty without one
 */
const runningText = (running: number): string => {
  if (running === 0) {
    return ''
  }

  return running === 1 ? 'The running check finishes. ' : `The ${running} running checks finish. `
}

/**
 * Explains which limit paused the checks and what happens to the running ones and the queue.
 * @param {CheckPause} pause - Pause
 * @param {number} running - Running checks
 * @returns {string} - Sentences
 */
export const pauseDetail = (pause: CheckPause, running: number): string =>
  `${LIMIT_DETAILS[pause.limit]} ` +
  (pause.estimated ? 'Claude gave no reset time, sieb tries again at the estimated time. ' : '') +
  runningText(running) +
  'Queued checks start again on their own.'
