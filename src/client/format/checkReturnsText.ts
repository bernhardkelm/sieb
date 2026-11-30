import type { CheckView } from '#core/check.ts'

/**
 * Describes how often something put a check back into the queue.
 * @param {string} cause - Cause, such as "usage limit"
 * @param {number} returns - Times
 * @returns {string[]} - Text, none when it never happened
 */
const returnsText = (cause: string, returns: number): string[] =>
  returns === 0
    ? []
    : [`returned to the queue, ${cause}, ${returns === 1 ? 'once' : `${returns} times`}`]

/**
 * Describes how often a Claude limit and a stopped or lost worker put a check back into the queue.
 * @param {Pick<CheckView, 'limitReturns' | 'workerReturns'>} check - Check
 * @returns {string[]} - One text per cause that happened, such as "returned to the queue, usage limit, once"
 */
export const checkReturnsTexts = (
  check: Pick<CheckView, 'limitReturns' | 'workerReturns'>,
): string[] => [
  ...returnsText('usage limit', check.limitReturns),
  ...returnsText('worker stopped or lost', check.workerReturns),
]
