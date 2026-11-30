import type { ServerResponse } from 'node:http'

import { failureReason } from '#checker/failureReason.ts'
import { send } from '#checker/fetcher/httpJson.ts'
import { parsePrepareRequest, parseReleaseRequest } from '#checker/fetcher/parsePrepareRequest.ts'
import type { PrepareAnswer, PrepareError, PrepareRequest } from '#checker/prepare/prepareTypes.ts'
import type { PulledImage } from '#checker/workspace/resolveImage.ts'

/** What the prepare and release routes need */
export interface RouteDeps {
  prepare: (
    request: PrepareRequest,
    signal: AbortSignal,
    onPulled: (images: PulledImage[]) => void,
  ) => Promise<PrepareAnswer>
  release: (checkId: number) => Promise<void>
  log: (line: string) => void
}

/** The route handlers and the shutdown of what runs */
export interface PrepareRoutes {
  prepare: (body: unknown, res: ServerResponse) => Promise<void>
  release: (body: unknown, res: ServerResponse) => Promise<void>
  ready: () => boolean // no preparation and no release runs and the fetcher does not stop
  stop: () => Promise<void> // aborts the preparation, resolves once it and the releases are over
}

const FETCHER_STOPPED = 'the fetcher stopped'

/** The preparation in progress, the fetcher runs one at a time */
interface Running {
  checkId: number
  abort: AbortController
  done: Promise<unknown>
}

/**
 * Creates the prepare and release routes around one preparation at a time. A preparation stops
 * when the checker closes its request, and a release waits for it before wiping the check. A release
 * goes on when the checker closes its request, and no preparation starts before it is over: it wipes
 * by check id, so it would delete the next preparation of the same check.
 * @param {RouteDeps} deps - Prepare and release calls and log
 * @returns {PrepareRoutes} - Route handlers and stop call
 */
export const createPrepareRoutes = (deps: RouteDeps): PrepareRoutes => {
  const releases = new Set<Promise<void>>()
  let running: Running | null = null
  let stopping = false

  /**
   * Names what a preparation would collide with.
   * @returns {string | null} - Preparation or release under way, null when none is
   */
  const busyWith = (): string | null => {
    if (running !== null) {
      return `check ${running.checkId}`
    }

    return releases.size > 0 ? 'a release' : null
  }

  /**
   * Runs one preparation and answers 200 with the workspace or 422 with the reason, which names a
   * stop of the fetcher apart from a failed preparation.
   * @param {unknown} body - Request body
   * @param {ServerResponse} res - Response
   * @returns {Promise<void>}
   */
  const prepare = async (body: unknown, res: ServerResponse): Promise<void> => {
    const request = parsePrepareRequest(body)

    if (request === null) {
      send(res, 400, { error: 'invalid prepare request' })

      return
    }

    if (stopping) {
      send(res, 422, { error: FETCHER_STOPPED, pulled: [], stopped: true } satisfies PrepareError)

      return
    }

    const busy = busyWith()

    if (busy !== null) {
      send(res, 409, { error: `busy with ${busy}` })

      return
    }

    const abort = new AbortController()
    let pulled: PulledImage[] = []
    const run = deps.prepare(request, abort.signal, (images) => {
      pulled = images
    })

    res.on('close', () => {
      if (!res.writableFinished) {
        abort.abort('the checker closed the request')
      }
    })
    running = { checkId: request.checkId, abort, done: run.catch(() => undefined) }

    try {
      send(res, 200, await run)
    } catch (error) {
      const reason = failureReason(error, abort.signal)

      deps.log(
        `[sieb-fetcher] check ${request.checkId} ${abort.signal.aborted ? 'stopped' : 'failed'}: ${reason}`,
      )
      send(res, 422, { error: reason, pulled, stopped: stopping } satisfies PrepareError)
    } finally {
      running = null
    }
  }

  /**
   * Stops a running preparation of the check and wipes its directories.
   * @param {number} checkId - Check id
   * @returns {Promise<void>}
   */
  const wipe = async (checkId: number): Promise<void> => {
    const current = running

    if (current?.checkId === checkId) {
      current.abort.abort('released by the checker')
      await current.done
    }

    await deps.release(checkId)
  }

  /**
   * Releases a check, which keeps the fetcher busy until its directories are wiped.
   * @param {unknown} body - Request body
   * @param {ServerResponse} res - Response
   * @returns {Promise<void>}
   */
  const release = async (body: unknown, res: ServerResponse): Promise<void> => {
    const checkId = parseReleaseRequest(body)

    if (checkId === null) {
      send(res, 400, { error: 'invalid release request' })

      return
    }

    const wiped = wipe(checkId)

    releases.add(wiped)

    try {
      await wiped
    } finally {
      releases.delete(wiped)
    }

    send(res, 204)
  }

  return {
    prepare,
    release,
    ready: () => busyWith() === null && !stopping,
    stop: async () => {
      stopping = true
      running?.abort.abort(FETCHER_STOPPED)
      await Promise.allSettled([running?.done, ...releases])
    },
  }
}
