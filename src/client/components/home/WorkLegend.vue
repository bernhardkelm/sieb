<script setup lang="ts">
import type { WorkKind } from '#core/openWork.ts'
import { formatCount } from '@/format/count'

defineProps<{
  entries: { kind: WorkKind; label: string; value: number; detail?: string }[]
}>()
</script>

<template>
  <ul class="work-legend">
    <li v-for="entry in entries" :key="entry.kind" :class="entry.kind">
      <span class="swatch" aria-hidden="true" />
      <span class="value">{{ formatCount(entry.value) }}</span>
      <span class="label">
        {{ entry.detail ? `${entry.label}, ${entry.detail}` : entry.label }}
      </span>
    </li>
  </ul>
</template>

<style scoped src="@/components/home/workColors.css"></style>

<style scoped>
.work-legend {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-0-5) var(--space-4);
  margin: 0;
  padding: 0;
  font-size: var(--font-size-sm);
  list-style: none;
}

.work-legend > li {
  display: inline-flex;
  align-items: baseline;
  gap: var(--space-1-5);
  white-space: nowrap;
}

.swatch {
  width: var(--space-2);
  height: var(--space-2);
  border-radius: var(--border-width-strong);
  background: var(--work-color);
  forced-color-adjust: none;
}

.value {
  font-weight: var(--font-weight-semibold);
  font-variant-numeric: tabular-nums;
}

.label {
  color: var(--color-text-muted);
}
</style>
