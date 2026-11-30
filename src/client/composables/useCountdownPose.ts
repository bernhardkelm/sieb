import { ref, watch, type Ref } from 'vue'

export interface CountdownPose {
  /** Changes with every pause and resume, as the key that restarts the animation */
  run: Ref<number>
  /** Time in ms counted down before the current run */
  elapsed: Ref<number>
}

/**
 * Keeps the pose of a countdown animation that pauses and resumes. Each pause and resume starts a
 * new run from the counted time, since a hidden tab does not render and would skip a play state.
 * @param {() => boolean} paused - Whether the countdown stands still
 * @returns {CountdownPose} - Run key and counted time
 */
export const useCountdownPose = (paused: () => boolean): CountdownPose => {
  const run = ref(0)
  const elapsed = ref(0)
  let startedAt = Date.now()

  watch(paused, (stopped) => {
    if (stopped) {
      elapsed.value += Date.now() - startedAt
    } else {
      startedAt = Date.now()
    }

    run.value += 1
  })

  return { run, elapsed }
}
