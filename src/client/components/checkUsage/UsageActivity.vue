<script setup lang="ts">
import { computed, ref } from 'vue'

import {
  hasUsage,
  METRIC_SPECS,
  USAGE_METRICS,
  type UsageMetric,
} from '@/components/checkUsage/usageChart'
import UsageChart from '@/components/checkUsage/UsageChart.vue'
import UsageDayTable from '@/components/checkUsage/UsageDayTable.vue'
import UsageSplit from '@/components/checkUsage/UsageSplit.vue'
import ChoiceSwitcher from '@/components/common/ChoiceSwitcher.vue'
import SectionHeading from '@/components/common/SectionHeading.vue'
import { useCheckUsageStore } from '@/stores/checkUsageStore'

const usage = useCheckUsageStore()
const metric = ref<UsageMetric>('checks')

const days = computed(() => usage.overview?.days ?? [])

const METRICS = USAGE_METRICS.map((value) => ({ value, label: METRIC_SPECS[value].label }))
</script>

<template>
  <section v-if="usage.overview" class="check-section" aria-labelledby="checks-days">
    <SectionHeading id="checks-days" :level="2">Last 30 days</SectionHeading>
    <div class="usage">
      <template v-if="hasUsage(days)">
        <ChoiceSwitcher
          class="metrics"
          label="Values of the chart"
          :value="metric"
          :options="METRICS"
          @select="metric = $event"
        />
        <UsageChart :days="days" :metric="metric" />
        <div class="visually-hidden"><UsageDayTable :days="days" /></div>
      </template>
      <p v-else class="none">No check ended in the last 30 days.</p>
      <UsageSplit :splits="usage.overview.splits" />
    </div>
  </section>
</template>

<style scoped src="@/components/checks/checkSection.css"></style>

<style scoped src="@/components/checkUsage/usageCard.css"></style>

<style scoped>
.metrics {
  align-self: flex-start;
}
</style>
