<script setup lang="ts">
import { USAGE_WINDOWS, type UsageTotals, type UsageWindow } from '#core/checkUsage/overview.ts'
import { USAGE_FIELDS, USAGE_WINDOW_LABELS } from '@/format/checkUsageText'

defineProps<{
  windows: Record<UsageWindow, UsageTotals>
}>()
</script>

<template>
  <table class="usage-windows">
    <thead>
      <tr>
        <td />
        <th v-for="window in USAGE_WINDOWS" :key="window" scope="col">
          <span class="visually-hidden">Last </span>{{ USAGE_WINDOW_LABELS[window] }}
        </th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="field in USAGE_FIELDS" :key="field.label">
        <th scope="row">{{ field.label }}</th>
        <td v-for="window in USAGE_WINDOWS" :key="window">{{ field.value(windows[window]) }}</td>
      </tr>
    </tbody>
  </table>
</template>

<style scoped src="@/components/checkUsage/usageTable.css"></style>

<style scoped>
.usage-windows {
  width: 100%;
}
</style>
