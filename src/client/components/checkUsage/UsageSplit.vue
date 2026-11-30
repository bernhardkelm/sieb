<script setup lang="ts">
import { ref } from 'vue'

import {
  USAGE_DIMENSIONS,
  USAGE_WINDOWS,
  type CheckUsageOverview,
  type UsageWindow,
} from '#core/checkUsage/overview.ts'
import UsageSplitTable from '@/components/checkUsage/UsageSplitTable.vue'
import ChoiceSwitcher from '@/components/common/ChoiceSwitcher.vue'
import { USAGE_WINDOW_LABELS } from '@/format/checkUsageText'

defineProps<{
  splits: CheckUsageOverview['splits']
}>()

const usageWindow = ref<UsageWindow>('last30Days')

const WINDOWS = USAGE_WINDOWS.map((value) => ({
  value,
  label: USAGE_WINDOW_LABELS[value],
  description: `Last ${USAGE_WINDOW_LABELS[value]}`,
}))
</script>

<template>
  <details class="usage-split">
    <summary>By model, effort and tier</summary>
    <div class="content">
      <ChoiceSwitcher
        label="Window of the split"
        :value="usageWindow"
        :options="WINDOWS"
        @select="usageWindow = $event"
      />
      <UsageSplitTable
        v-for="dimension in USAGE_DIMENSIONS"
        :key="dimension"
        :dimension="dimension"
        :groups="splits[usageWindow][dimension]"
      />
      <p class="note">
        A check counts under the model with the most output tokens and under its effort setting.
        Cancelled checks are not counted. Proposal, unsure, no proposal and failed are shares of the
        checks. Unsure is an inconclusive proposal or one of low confidence. Escalated is the share
        of the checks that were checked once more with a stronger model or more effort; those second
        checks are the row Escalation, not their tier.
      </p>
    </div>
  </details>
</template>

<style scoped src="@/components/checkUsage/usageCard.css"></style>

<style scoped>
summary {
  width: fit-content;
  border-radius: var(--radius-sm);
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
  cursor: pointer;
}

summary:hover {
  color: var(--color-text);
}

.content {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-3);
  padding-top: var(--space-2);
}
</style>
