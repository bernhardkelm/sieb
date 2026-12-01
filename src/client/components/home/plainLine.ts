const MAX_LENGTH = 160

// control, zero width and bidirectional formatting characters could reorder or hide text of a row
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu

/**
 * Turns text by others into one short line.
 * @param {string} text - Text
 * @returns {string} - Line without invisible characters, cut with an ellipsis
 */
export const plainLine = (text: string): string => {
  const line = text.replace(INVISIBLE, ' ').replace(/\s+/gu, ' ').trim()

  return line.length > MAX_LENGTH ? `${line.slice(0, MAX_LENGTH - 1).trimEnd()}…` : line
}
