const TIME = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' })
const DAY_TIME = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})

/**
 * Formats a local time of day, with the day when it is not today.
 * @param {string} iso - ISO timestamp
 * @param {Date} now - Current time
 * @returns {string} - Text such as "15:04" or "Tue, Jun 2, 15:04"
 */
export const clockText = (iso: string, now: Date): string => {
  const at = new Date(iso)

  return (at.toDateString() === now.toDateString() ? TIME : DAY_TIME).format(at)
}
