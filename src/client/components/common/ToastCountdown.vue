<script setup lang="ts">
import { computed } from 'vue'

import { useCountdownPose } from '@/composables/useCountdownPose'

const props = defineProps<{
  /** Time in ms until the bar is empty, Infinity for a full, static bar */
  duration: number
  paused: boolean
}>()

const { run, elapsed } = useCountdownPose(() => props.paused)

const counting = computed(() => Number.isFinite(props.duration))
const pose = computed(() =>
  counting.value
    ? {
        animationDuration: `${props.duration}ms`,
        animationDelay: `${-elapsed.value}ms`,
        animationPlayState: props.paused ? 'paused' : 'running',
      }
    : undefined,
)
</script>

<template>
  <div class="track" aria-hidden="true">
    <div :key="run" class="bar" :class="{ counting }" :style="pose" />
  </div>
</template>

<style scoped>
/* clips the bar at the rounded corners, clipping the toast would cut its focus rings */
.track {
  position: absolute;
  inset: 0;
  overflow: hidden;
  border-radius: inherit;
  pointer-events: none;
}

.bar {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  height: var(--toast-bar-height);
  background: var(--toast-bar-color);
  transform-origin: left;
}

.counting {
  animation: countdown linear forwards;
}

@keyframes countdown {
  from {
    transform: scaleX(1);
  }

  to {
    transform: scaleX(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .counting {
    animation: none;
  }
}
</style>
