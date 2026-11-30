/**
 * Formats a share as a whole percentage, a non-zero share below one percent as "<1%".
 * @param {number} share - Share from 0 to 1
 * @returns {string} - Percentage
 */
export const formatShare = (share: number): string => {
  if (share > 0 && share < 0.01) {
    return '<1%'
  }

  return `${Math.round(share * 100)}%`
}
