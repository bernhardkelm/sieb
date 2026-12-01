<script setup lang="ts">
import { computed, ref } from 'vue'

import { WORK_KINDS } from '#core/openWork.ts'
import { dayStep } from '@/components/checkUsage/usageChart'
import ChartTable from '@/components/home/ChartTable.vue'
import OpenWorkReadout from '@/components/home/OpenWorkReadout.vue'
import { nearestPoint, pointX, workArea } from '@/components/home/workArea'
import { WORK_LABELS } from '@/components/home/workFinding'
import type { TrendPoint } from '@/components/home/workTrend'
import { formatCount } from '@/format/count'
import { formatAbsolute, formatDate } from '@/format/relativeTime'

const props = defineProps<{
  /** Oldest first, now last, at least two */
  points: TrendPoint[]
}>()

const selected = ref<number | null>(null)
const chart = computed(() => workArea(props.points))
const last = computed(() => props.points.length - 1)
const active = computed(() => Math.min(selected.value ?? last.value, last.value))
const activePoint = computed(() => props.points[active.value]!)
const activeX = computed(() => pointX(props.points, active.value))
const activeText = computed(() => {
  const { at, total, split } = activePoint.value
  const parts =
    split === null
      ? []
      : WORK_KINDS.map((kind) => `${split[kind]} ${WORK_LABELS[kind].toLowerCase()}`)

  return `${formatAbsolute(at)}: ${[`${total} in total`, ...parts].join(', ')}`
})
const rows = computed(() =>
  props.points.map(({ at, total, split }) => [
    formatAbsolute(at),
    ...WORK_KINDS.map((kind) => split?.[kind] ?? 'not recorded'),
    total,
  ]),
)
const head = ['Time', ...WORK_KINDS.map((kind) => WORK_LABELS[kind]), 'Total']

/**
 * Selects the point nearest to the pointer.
 * @param {PointerEvent} event - Pointer event on the plot
 * @returns {void}
 */
const onPointer = (event: PointerEvent): void => {
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect()

  selected.value = nearestPoint(props.points, ((event.clientX - box.left) / box.width) * 100)
}

/**
 * Moves the selected point; other keys stay with the page.
 * @param {KeyboardEvent} event - Key press on the plot
 * @returns {void}
 */
const onKeydown = (event: KeyboardEvent): void => {
  const next =
    event.metaKey || event.ctrlKey || event.altKey
      ? null
      : dayStep(event.key, active.value, props.points.length)

  if (next === null) {
    return
  }

  event.preventDefault()
  selected.value = next
}
</script>

<template>
  <div class="open-work-chart">
    <div
      class="plot"
      role="slider"
      tabindex="0"
      aria-label="Point in time of the open work chart"
      aria-orientation="horizontal"
      aria-valuemin="1"
      :aria-valuemax="points.length"
      :aria-valuenow="active + 1"
      :aria-valuetext="activeText"
      @keydown="onKeydown"
      @pointermove="onPointer"
      @pointerdown="onPointer"
      @pointerleave="selected = null"
      @blur="selected = null"
    >
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <g v-for="band in chart.bands" :key="band.kind" :class="band.kind">
          <path class="fill" :d="band.fill" />
          <path v-if="band.line" class="line" :d="band.line" />
        </g>
        <path v-if="chart.totalLine" class="line total" :d="chart.totalLine" />
      </svg>
      <span class="max" aria-hidden="true">{{ formatCount(chart.max) }}</span>
      <template v-if="selected !== null">
        <span class="crosshair" aria-hidden="true" :style="{ left: `${activeX}%` }" />
        <OpenWorkReadout :point="activePoint" :x-percent="activeX" aria-hidden="true" />
      </template>
    </div>
    <p class="axis" aria-hidden="true">
      <span>{{ formatDate(points[0]!.at) }}</span>
      <span>Today</span>
    </p>
    <ChartTable caption="Open work over time" :head="head" :rows="rows" />
  </div>
</template>

<style scoped src="@/components/home/workColors.css"></style>

<style scoped>
.open-work-chart {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: var(--space-1);
}

.plot {
  position: relative;
  flex: 1;
  min-height: var(--home-plot-height);
  border-top: var(--border-width) solid var(--color-border);
  border-bottom: var(--border-width) solid var(--color-border-strong);
  touch-action: pan-y;
}

svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
}

.fill {
  fill: color-mix(in srgb, var(--work-color) var(--work-area-strength), transparent);
}

.line {
  fill: none;
  stroke: var(--work-color);
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: var(--sparkline-stroke);
  vector-effect: non-scaling-stroke;
}

.max {
  position: absolute;
  right: 0;
  bottom: 100%;
  color: var(--color-text-subtle);
  font-size: var(--font-size-xs);
  font-variant-numeric: tabular-nums;
  pointer-events: none;
}

.crosshair {
  position: absolute;
  top: 0;
  bottom: 0;
  border-left: var(--border-width) solid var(--color-border-strong);
  pointer-events: none;
}

.axis {
  display: flex;
  justify-content: space-between;
  color: var(--color-text-subtle);
  font-size: var(--font-size-xs);
}

/* snapshots from before the split was recorded */
.total {
  stroke: var(--color-text);
}

@media (forced-colors: active) {
  .fill,
  .line {
    forced-color-adjust: none;
  }
}
</style>
