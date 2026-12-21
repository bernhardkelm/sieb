import { readonly, ref, type DeepReadonly, type Ref } from 'vue'

import type { BulkRunOptions } from '@/api/proposalBulkApi'

export interface BulkProgress {
  /** writing while requests run, refreshing while the list reloads afterwards */
  phase: 'writing' | 'refreshing'
  done: number
  total: number
}

export interface BulkProgressState {
  /** Progress of the running bulk action, null while none runs */
  progress: DeepReadonly<Ref<BulkProgress | null>>
  /** Whether the user asked to stop after the current request */
  stopping: Readonly<Ref<boolean>>
  /** Options for the bulk API that report into this progress */
  runOptions: BulkRunOptions
  /** Starts a run of total proposals */
  start: (total: number) => void
  /** Switches to the reload of the list once every request ran */
  refreshing: () => void
  /** Ends the run */
  end: () => void
  /** Sends no further request once the current one returns */
  stop: () => void
}

/**
 * Tracks the progress of a bulk accept or reject: proposals handled so far, the reload of the
 * list afterwards, and a stop request that ends the run after the current request.
 * @returns {BulkProgressState} - Progress state, the API options and the phase actions
 */
export const useBulkProgress = (): BulkProgressState => {
  const progress = ref<BulkProgress | null>(null)
  const stopping = ref(false)

  /**
   * Starts a run of total proposals.
   * @param {number} total - Proposals the run sends
   * @returns {void}
   */
  const start = (total: number): void => {
    progress.value = { phase: 'writing', done: 0, total }
    stopping.value = false
  }

  /**
   * Switches to the reload of the list, the counts stay as the last request left them.
   * @returns {void}
   */
  const refreshing = (): void => {
    if (progress.value !== null) {
      progress.value = { ...progress.value, phase: 'refreshing' }
    }
  }

  /**
   * Ends the run.
   * @returns {void}
   */
  const end = (): void => {
    progress.value = null
    stopping.value = false
  }

  /**
   * Sends no further request once the current one returns.
   * @returns {void}
   */
  const stop = (): void => {
    stopping.value = true
  }

  return {
    progress: readonly(progress),
    stopping: readonly(stopping),
    runOptions: {
      onProgress: (done, total) => {
        progress.value = { phase: 'writing', done, total }
      },
      shouldStop: () => stopping.value,
    },
    start,
    refreshing,
    end,
    stop,
  }
}
