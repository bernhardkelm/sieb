<script setup lang="ts">
import { USAGE_OUTCOMES, type UsageDimension, type UsageGroup } from '#core/checkUsage/overview.ts'
import { escalatedText, outcomeText } from '@/components/checkUsage/usageSplit'
import {
  allTokens,
  USAGE_DIMENSION_LABELS,
  USAGE_OUTCOME_LABELS,
  usageAverageText,
  usageCostText,
  usageGroupLabel,
} from '@/format/checkUsageText'
import { formatCount } from '@/format/count'

defineProps<{
  dimension: UsageDimension
  /** Most checks first */
  groups: UsageGroup[]
}>()
</script>

<template>
  <div
    v-if="groups.length > 0"
    class="scroll"
    role="region"
    tabindex="0"
    :aria-label="`Usage by ${USAGE_DIMENSION_LABELS[dimension].toLowerCase()}`"
  >
    <table>
      <thead>
        <tr>
          <th scope="col">{{ USAGE_DIMENSION_LABELS[dimension] }}</th>
          <th scope="col">Checks</th>
          <th scope="col">Stopped</th>
          <th scope="col">Tokens</th>
          <th scope="col">Cost</th>
          <th scope="col">Average</th>
          <th v-for="outcome in USAGE_OUTCOMES" :key="outcome" scope="col">
            {{ USAGE_OUTCOME_LABELS[outcome] }}
          </th>
          <th v-if="dimension === 'tier'" scope="col">Escalated</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="group in groups" :key="group.key ?? ''">
          <th scope="row">{{ usageGroupLabel(dimension, group.key) }}</th>
          <td>{{ formatCount(group.checks) }}</td>
          <td>{{ formatCount(group.stoppedRuns) }}</td>
          <td>{{ formatCount(allTokens(group)) }}</td>
          <td>{{ usageCostText(group) }}</td>
          <td>{{ usageAverageText(group) }}</td>
          <td v-for="outcome in USAGE_OUTCOMES" :key="outcome">
            {{ outcomeText(group, outcome) }}
          </td>
          <td v-if="dimension === 'tier'">{{ escalatedText(group) }}</td>
        </tr>
      </tbody>
    </table>
  </div>
  <p v-else class="none">No check ended in this window.</p>
</template>

<style scoped src="@/components/checkUsage/usageTable.css"></style>

<style scoped>
.scroll {
  max-width: 100%;
  overflow-x: auto;
}

th {
  white-space: nowrap;
}

.none {
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}
</style>
