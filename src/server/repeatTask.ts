import { errorMessage } from '#core/errorMessage.ts'

export interface RepeatedTask {
  stop: () => void
}

/**
 * Runs a synchronous task once, a failure is logged and never thrown.
 * @param {string} name - Task name for the log line of a failure
 * @param {() => void} task - Task
 * @param {(message: string) => void} log - Logger
 * @returns {void}
 */
export const runLogged = (name: string, task: () => void, log: (message: string) => void): void => {
  try {
    task()
  } catch (error) {
    log(`[sieb] ${name} failed: ${errorMessage(error)}`)
  }
}

/**
 * Runs a synchronous task right away and then every interval without letting an error escape the
 * timer.
 * @param {string} name - Task name for the log line of a failure
 * @param {() => void} task - Task
 * @param {number} intervalMs - Pause between runs
 * @param {(message: string) => void} log - Logger
 * @returns {RepeatedTask} - Handle to stop the timer
 */
export const repeatTask = (
  name: string,
  task: () => void,
  intervalMs: number,
  log: (message: string) => void,
): RepeatedTask => {
  /**
   * Runs the task once, the next run tries again after a failure.
   * @returns {void}
   */
  const tick = (): void => {
    runLogged(name, task, log)
  }

  tick()
  const timer = setInterval(tick, intervalMs)

  return {
    stop: () => {
      clearInterval(timer)
    },
  }
}
