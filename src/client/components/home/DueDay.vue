<script setup lang="ts">
import { computed } from 'vue'

import HintTooltip from '@/components/common/HintTooltip.vue'
import { dueState } from '@/components/home/dueDay'
import { formatDay } from '@/format/relativeTime'

const props = defineProps<{
  /** Day as YYYY-MM-DD */
  day: string
  /** Today as YYYY-MM-DD */
  today: string
  /** Shows an overdue day as a warning only, for days that set no deadline */
  calm?: boolean
}>()

const state = computed(() => dueState(props.day, props.today))
const tone = computed(() =>
  props.calm && state.value.tone === 'overdue' ? 'due' : state.value.tone,
)
const date = computed(() => formatDay(props.day))
</script>

<template>
  <HintTooltip :text="date">
    <time class="due-day" :class="tone" :datetime="day">{{ state.text }}</time>
  </HintTooltip>
</template>

<style scoped>
.due-day {
  flex: none;
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.due {
  color: var(--color-warning);
  font-weight: var(--font-weight-medium);
}

.overdue {
  color: var(--color-danger);
  font-weight: var(--font-weight-medium);
}
</style>
