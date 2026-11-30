<script setup lang="ts">
import { computed, ref } from 'vue'

import type { UsageDay } from '#core/checkUsage/overview.ts'
import {
  dayStep,
  METRIC_SPECS,
  usageBars,
  usageDayText,
  type UsageMetric,
} from '@/components/checkUsage/usageChart'
import { formatDay } from '@/format/relativeTime'

const props = defineProps<{
  /** Oldest first, today last */
  days: UsageDay[]
  metric: UsageMetric
}>()

const selected = ref<number | null>(null)

const chart = computed(() => usageBars(props.days, props.metric))
const last = computed(() => props.days.length - 1)
const active = computed(() => Math.min(selected.value ?? last.value, last.value))
const activeDay = computed(() => props.days[active.value]!)
const maxText = computed(() => METRIC_SPECS[props.metric].text(chart.value.max))

/**
 * Moves the selected day; other keys stay with the page.
 * @param {KeyboardEvent} event - Key press on the plot
 * @returns {void}
 */
const onKeydown = (event: KeyboardEvent): void => {
  const next =
    event.metaKey || event.ctrlKey || event.altKey
      ? null
      : dayStep(event.key, active.value, props.days.length)

  if (next === null) {
    return
  }

  event.preventDefault()
  selected.value = next
}
</script>

<template>
  <div class="usage-chart">
    <p class="readout">
      <span class="day">{{ formatDay(activeDay.day) }}</span> {{ usageDayText(activeDay) }}
    </p>
    <div
      class="plot"
      role="slider"
      tabindex="0"
      aria-label="Day of the usage chart"
      aria-orientation="horizontal"
      aria-valuemin="1"
      :aria-valuemax="days.length"
      :aria-valuenow="active + 1"
      :aria-valuetext="`${formatDay(activeDay.day)}: ${usageDayText(activeDay)}`"
      @keydown="onKeydown"
      @pointerleave="selected = null"
    >
      <span class="max" aria-hidden="true">{{ maxText }}</span>
      <span
        v-for="({ day, heightPercent }, index) in chart.bars"
        :key="day.day"
        class="column"
        :class="{ active: index === active }"
        :data-day="day.day"
        aria-hidden="true"
        @pointerenter="selected = index"
        @pointerdown="selected = index"
      >
        <span class="track">
          <span v-if="heightPercent > 0" class="bar" :style="{ height: `${heightPercent}%` }" />
        </span>
        <span class="mark" :class="{ hit: day.limitHits > 0 }" />
      </span>
    </div>
    <p class="axis" aria-hidden="true">
      <span>{{ formatDay(days[0]!.day) }}</span>
      <span class="legend"><span class="mark hit" /> limit reached</span>
      <span>Today</span>
    </p>
  </div>
</template>

<style scoped src="@/components/checkUsage/usageChart.css"></style>
