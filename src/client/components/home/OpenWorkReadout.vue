<script setup lang="ts">
import { computed } from 'vue'

import { WORK_KINDS } from '#core/openWork.ts'
import { WORK_LABELS } from '@/components/home/workFinding'
import type { TrendPoint } from '@/components/home/workTrend'
import { formatCount } from '@/format/count'
import { formatAbsolute } from '@/format/relativeTime'

const props = defineProps<{
  point: TrendPoint
  /** Position of the crosshair in percent of the plot */
  xPercent: number
}>()

const onLeft = computed(() => props.xPercent > 50)
const rows = computed(() => {
  const { split } = props.point

  return split === null
    ? []
    : [...WORK_KINDS].reverse().map((kind) => ({ kind, value: split[kind] }))
})
</script>

<template>
  <div class="readout" :class="{ left: onLeft }" :style="{ left: `${xPercent}%` }">
    <p class="day">{{ formatAbsolute(point.at) }}</p>
    <p v-for="{ kind, value } in rows" :key="kind" class="row" :class="kind">
      <span class="key" />
      <span class="value">{{ formatCount(value) }}</span>
      <span class="label">{{ WORK_LABELS[kind] }}</span>
    </p>
    <p class="row">
      <span />
      <span class="value">{{ formatCount(point.total) }}</span>
      <span class="label">Total</span>
    </p>
  </div>
</template>

<style scoped src="@/components/home/workColors.css"></style>

<style scoped>
.readout {
  position: absolute;
  top: 0;
  z-index: var(--z-raised);
  padding: var(--space-1-5) var(--space-2);
  border-radius: var(--radius);
  background: var(--color-surface-raised);
  box-shadow: var(--shadow-md);
  font-size: var(--font-size-sm);
  pointer-events: none;
  white-space: nowrap;
  transform: translateX(var(--space-2));
}

.left {
  transform: translateX(calc(-100% - var(--space-2)));
}

.day,
.label {
  color: var(--color-text-muted);
}

.row {
  display: grid;
  grid-template-columns: var(--space-3) max-content max-content;
  align-items: center;
  gap: var(--space-1-5);
}

.key {
  border-top: var(--border-width-strong) solid var(--work-color);
}

.value {
  font-weight: var(--font-weight-semibold);
  font-variant-numeric: tabular-nums;
}
</style>
