import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'

import { readJson, send } from '#checker/fetcher/httpJson.ts'
import { localAuth } from '#checker/fetcher/localAuth.ts'
import { createPrepareRoutes, type RouteDeps } from '#checker/fetcher/prepareRoutes.ts'
import { wait } from '#checker/wait.ts'

/** Longest wait for what runs when the fetcher stops, well inside the grace period of the pod */
export const FETCHER_STOP_MS = 10_000

/** What the local endpoint needs */
export interface FetcherServerDeps extends RouteDeps {
  secret: string // SIEB_FETCHER_LOCAL_SECRET
  stopMs?: number // shortens FETCHER_STOP_MS in tests
}

/** The local endpoint and its shutdown */
export interface FetcherServer {
  server: Server
  stop: () => Promise<void> // aborts a running preparation, resolves with every connection closed
}

/**
 * Creates the fetcher's local endpoint for the checker of the same pod: POST /ready, /prepare
 * and /release, each with the local secret as bearer token. /ready answers 409 while a preparation or
 * a release still runs and while the fetcher stops. A stop sends the pending answers and closes each
 * connection with its answer, so a checker that keeps asking does not hold it up.
 * @param {FetcherServerDeps} deps - Secret, prepare and release calls and log
 * @returns {FetcherServer} - Server, not yet listening, and its stop call
 */
export const createFetcherServer = (deps: FetcherServerDeps): FetcherServer => {
  const authorized = localAuth(deps.secret)
  const routes = createPrepareRoutes(deps)

  /**
   * Routes one request after checking method and bearer token.
   * @param {IncomingMessage} req - Request
   * @param {ServerResponse} res - Response
   * @returns {Promise<void>}
   */
  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    if (req.method !== 'POST') {
      send(res, 405)

      return
    }

    if (!authorized(req.headers.authorization)) {
      send(res, 401)

      return
    }

    const body = await readJson(req)

    if (req.url === '/ready') {
      send(res, routes.ready() ? 204 : 409)
    } else if (req.url === '/prepare') {
      await routes.prepare(body, res)
    } else if (req.url === '/release') {
      await routes.release(body, res)
    } else {
      send(res, 404)
    }
  }

  const open = new Set<ServerResponse>()
  let stopping = false

  /**
   * Makes the connection of a pending answer close with it.
   * @param {ServerResponse} res - Response
   * @returns {void}
   */
  const closeAfter = (res: ServerResponse): void => {
    if (!res.headersSent) {
      res.setHeader('connection', 'close')
    }
  }

  const server = createServer((req, res) => {
    open.add(res)
    res.on('close', () => open.delete(res))

    if (stopping) {
      closeAfter(res)
    }

    handle(req, res).catch(() => {
      if (!res.headersSent) {
        send(res, 500)
      }
    })
  })

  /**
   * Stops the endpoint: aborts the preparation, lets it and the releases end and be answered for at
   * most FETCHER_STOP_MS, then cuts what is left.
   * @returns {Promise<void>}
   */
  const stop = async (): Promise<void> => {
    const { promise: closed, resolve } = Promise.withResolvers<void>()
    const done = new AbortController()

    stopping = true
    open.forEach(closeAfter)
    server.close(() => resolve())
    await Promise.race([
      Promise.all([routes.stop(), closed]),
      wait(deps.stopMs ?? FETCHER_STOP_MS, done.signal),
    ])
    done.abort()
    server.closeAllConnections()
  }

  return { server, stop }
}
