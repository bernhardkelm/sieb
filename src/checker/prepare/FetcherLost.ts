/** The fetcher stopped, is unreachable or busy, which says nothing about the check itself */
export class FetcherLost extends Error {
  /**
   * Creates the error with a short reason for the log.
   * @param {string} message - Short reason, no secrets
   * @returns {void}
   */
  constructor(message: string) {
    super(message)
    this.name = 'FetcherLost'
  }
}
