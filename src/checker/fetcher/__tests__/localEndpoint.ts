import { once } from 'node:events'
import type { AddressInfo } from 'node:net'

import { LOCAL_SECRET } from '#checker/fetcher/__tests__/fetchFixtures.ts'
import {
  createFetcherServer,
  type FetcherServer,
  type FetcherServerDeps,
} from '#checker/fetcher/fetcherServer.ts'
import { postLocal, type LocalAnswer } from '#checker/prepare/localHttp.ts'

/** A listening local endpoint */
export interface LocalEndpoint extends FetcherServer {
  url: string
  post: (path: string, body?: unknown, signal?: AbortSignal) => Promise<LocalAnswer>
}

export const PREPARE_BODY = {
  checkId: 7,
  images: [{ imageRef: 'ghcr.io/acme/app:1', imageDigest: null, tag: '1' }],
  timeoutMs: 60_000,
}

/**
 * Starts the local endpoint on a free loopback port.
 * @param {Partial<FetcherServerDeps>} deps - Prepare and release replacements
 * @returns {Promise<LocalEndpoint>} - Server, stop, base URL and a post call
 */
export const startEndpoint = async (
  deps: Partial<FetcherServerDeps> = {},
): Promise<LocalEndpoint> => {
  const fetcher = createFetcherServer({
    secret: LOCAL_SECRET,
    prepare: () => Promise.reject(new Error('not prepared')),
    release: async () => undefined,
    log: () => undefined,
    ...deps,
  })

  fetcher.server.listen(0, '127.0.0.1')
  await once(fetcher.server, 'listening')
  const url = `http://127.0.0.1:${(fetcher.server.address() as AddressInfo).port}`

  return {
    ...fetcher,
    url,
    post: (path, body = {}, signal = new AbortController().signal) =>
      postLocal({ baseUrl: url, path, secret: LOCAL_SECRET, body, signal }),
  }
}
