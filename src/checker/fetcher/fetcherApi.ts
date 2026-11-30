import type { FetchAccess, SourceAnswer, SourceRequest } from '#core/privateAccess.ts'
import { errorMessage } from '#core/errorMessage.ts'
import { isRetryableStatus } from '#checker/api/retryPolicy.ts'
import { CheckFailure } from '#checker/CheckFailure.ts'
import { parseFetchAccess, parseSourceAnswer } from '#checker/fetcher/parseAccess.ts'
import {
  RetryableFailure,
  retryRequest,
  type RequestContext,
} from '#checker/fetcher/retryRequest.ts'

const REQUEST_TIMEOUT_MS = 15_000

/** Client of sieb's fetcher routes on the worker listener */
export interface FetcherApi {
  access: (checkId: number, context: RequestContext) => Promise<FetchAccess>
  source: (checkId: number, body: SourceRequest, context: RequestContext) => Promise<SourceAnswer>
}

/** Options of the fetcher API client */
export interface FetcherApiOptions {
  baseUrl: string
  secret: string // SIEB_FETCHER_SECRET
  fetch?: typeof globalThis.fetch
}

/**
 * Reads the error code of a refusal.
 * @param {string} text - Body of a 404 or 409 answer
 * @returns {string | null} - Code, null without a JSON error body
 */
const refusalOf = (text: string): string | null => {
  try {
    const body = JSON.parse(text) as { error?: unknown }

    return typeof body.error === 'string' ? body.error : null
  } catch {
    return null
  }
}

/**
 * Creates the client of sieb's fetcher routes, every request carries the fetcher secret as
 * bearer token. A 409 not_pullable means the check's finding has no pullable image left, any
 * other 404 or 409 that the check is no longer running. Network errors, timeouts, rate limits and
 * server errors are retried, see retryRequest.
 * @param {FetcherApiOptions} options - Base URL, secret and an optional fetch implementation
 * @returns {FetcherApi} - Access and source calls
 */
export const createFetcherApi = (options: FetcherApiOptions): FetcherApi => {
  const fetch = options.fetch ?? globalThis.fetch

  /**
   * Posts JSON to a fetcher route once and returns the parsed answer.
   * @param {string} step - Step name for the error text
   * @param {string} path - Request path
   * @param {unknown} body - JSON body
   * @param {AbortSignal} signal - Ends the request before its timeout
   * @returns {Promise<unknown>} - Parsed JSON answer
   * @throws {Error} - RetryableFailure, or CheckFailure for a final status or a body that is no JSON
   */
  const post = async (
    step: string,
    path: string,
    body: unknown,
    signal: AbortSignal,
  ): Promise<unknown> => {
    let response: Response
    let text: string

    try {
      response = await fetch(`${options.baseUrl}${path}`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${options.secret}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.any([AbortSignal.timeout(REQUEST_TIMEOUT_MS), signal]),
      })
      text = await response.text()
    } catch (error) {
      throw new RetryableFailure(`${step} failed: ${errorMessage(error)}`)
    }

    if (response.status === 404 || response.status === 409) {
      throw new CheckFailure(
        refusalOf(text) === 'not_pullable'
          ? 'the image is no longer pullable'
          : 'the check is no longer running in sieb',
      )
    }

    if (!response.ok) {
      const reason = `${step} failed: sieb answered ${response.status}`

      throw isRetryableStatus(response.status)
        ? new RetryableFailure(reason)
        : new CheckFailure(reason)
    }

    try {
      return JSON.parse(text)
    } catch {
      throw new CheckFailure(`${step} failed: the answer is no JSON`)
    }
  }

  /**
   * Posts JSON to a route of a check, with retries.
   * @param {string} step - Step name for the error text
   * @param {{ checkId: number; route: string; body: unknown }} target - Check, route and JSON body
   * @param {RequestContext} context - Abort signal, deadline and log of the preparation
   * @returns {Promise<unknown>} - Parsed JSON answer
   * @throws {CheckFailure} - For a final failure, when the time is up or after an abort
   */
  const ask = (
    step: string,
    { checkId, route, body }: { checkId: number; route: string; body: unknown },
    context: RequestContext,
  ): Promise<unknown> =>
    retryRequest(`check ${checkId}`, context, (signal) =>
      post(step, `/worker/checks/${checkId}/${route}`, body, signal),
    )

  return {
    access: async (checkId, context) =>
      parseFetchAccess(
        await ask('registry access request', { checkId, route: 'access', body: {} }, context),
      ),
    source: async (checkId, body, context) =>
      parseSourceAnswer(await ask('source request', { checkId, route: 'source', body }, context)),
  }
}
