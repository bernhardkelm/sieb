import type { CheckView } from '#core/check.ts'

/**
 * Names the cancel button of an open check in a list, where one CVE can stand on several images.
 * @param {CheckView} check - Queued or running check
 * @returns {string} - Accessible name
 */
export const cancelCheckLabel = ({ state, vulnId, imageRef }: CheckView): string =>
  `Cancel the ${state} check of ${vulnId} in ${imageRef}`
