<script setup lang="ts">
import type { UsageDay } from '#core/checkUsage/overview.ts'
import { allTokens, usageCostText } from '@/format/checkUsageText'
import { formatCount } from '@/format/count'
import { formatDay } from '@/format/relativeTime'

defineProps<{
  days: UsageDay[]
}>()
</script>

<template>
  <table>
    <caption>
      Usage per day
    </caption>
    <thead>
      <tr>
        <th scope="col">Day</th>
        <th scope="col">Checks</th>
        <th scope="col">Stopped by a limit</th>
        <th scope="col">Cost estimate</th>
        <th scope="col">Tokens</th>
        <th scope="col">Limits reached</th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="day in days" :key="day.day">
        <th scope="row">{{ formatDay(day.day) }}</th>
        <td>{{ formatCount(day.checks) }}</td>
        <td>{{ formatCount(day.stoppedRuns) }}</td>
        <td>{{ usageCostText(day) }}</td>
        <td>{{ formatCount(allTokens(day)) }}</td>
        <td>{{ formatCount(day.limitHits) }}</td>
      </tr>
    </tbody>
  </table>
</template>
