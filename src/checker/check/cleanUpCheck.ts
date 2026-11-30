import { once } from 'node:events'

import { wipeCheckDir } from '#checker/check/wipe.ts'
import { delayedSignal } from '#checker/delayedSignal.ts'
import type { WorkspacePreparer } from '#checker/prepare/prepareTypes.ts'

/** Longest clean-up once the worker stops, the volumes go with the pod */
export const CLEANUP_AFTER_STOP_MS = 8000

/** What cleaning up a check needs */
export interface CleanUpDeps {
  preparer: WorkspacePreparer
  stopSignal: AbortSignal
  log: (line: string) => void
}

/** The check to clean up */
export interface CleanUpTarget {
  checkId: number
  root: string // private check directory
  prepared: boolean // a preparation was started, so there may be something to release
}

/**
 * Releases the workspace and wipes the private check directory. A worker stop gives both
 * CLEANUP_AFTER_STOP_MS.
 * @param {CleanUpDeps} deps - Preparer, stop signal and log
 * @param {CleanUpTarget} target - Check id, directory and whether a preparation was started
 * @returns {Promise<void>}
 */
export const cleanUpCheck = async (deps: CleanUpDeps, target: CleanUpTarget): Promise<void> => {
  const end = delayedSignal(deps.stopSignal, CLEANUP_AFTER_STOP_MS)
  const cleaned = Promise.all([
    target.prepared ? deps.preparer.release(target.checkId, end.signal) : undefined,
    wipeCheckDir(target.root, deps.log),
  ])

  await Promise.race([cleaned, once(end.signal, 'abort')])
  end.dispose()
}
