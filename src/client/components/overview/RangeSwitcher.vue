<script setup lang="ts">
import { STATS_RANGE_PERIODS, STATS_RANGES, type StatsRange } from '#core/statsRange.ts'
import ChoiceSwitcher from '@/components/common/ChoiceSwitcher.vue'

defineProps<{
  range: StatsRange
}>()

defineEmits<{ select: [range: StatsRange] }>()

const OPTIONS = STATS_RANGES.map((range) => ({
  value: range,
  label: range,
  description: `Last ${STATS_RANGE_PERIODS[range]}`,
}))
</script>

<template>
  <ChoiceSwitcher
    class="range-switcher"
    label="History range"
    :value="range"
    :options="OPTIONS"
    @select="$emit('select', $event)"
  />
</template>
