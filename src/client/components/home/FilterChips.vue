<script setup lang="ts">
import { computed } from 'vue'

import { bucketLabel, type DueBucket } from '@/components/home/dueBucket'
import type { HomeFilter } from '@/components/home/homeFilter'
import type { CellFilter } from '@/components/home/workGrid'
import AppIcon from '@/components/icons/AppIcon.vue'
import { EXPOSURE_FILTER_LABELS } from '@/format/labels'

const props = defineProps<{
  filter: HomeFilter
  /** Today as YYYY-MM-DD */
  today: string
}>()

const emit = defineEmits<{
  toggleCell: [cell: CellFilter]
  toggleDue: [bucket: DueBucket]
}>()

const chips = computed(() => {
  const { cell, due } = props.filter

  return [
    ...(cell === null
      ? []
      : [
          {
            key: 'cell',
            text:
              cell.exposure === null
                ? cell.row.label
                : `${cell.row.label}, ${EXPOSURE_FILTER_LABELS[cell.exposure]}`,
            clear: () => emit('toggleCell', cell),
          },
        ]),
    ...(due === null
      ? []
      : [
          {
            key: 'due',
            text: `Due: ${bucketLabel(due, props.today)}`,
            clear: () => emit('toggleDue', due),
          },
        ]),
  ]
})
</script>

<template>
  <div v-if="chips.length > 0" class="filter-chips">
    <span class="lead">Lists filtered to</span>
    <button
      v-for="chip in chips"
      :key="chip.key"
      type="button"
      class="filter-chip"
      :aria-label="`Remove filter ${chip.text}`"
      @click="chip.clear"
    >
      {{ chip.text }}
      <AppIcon name="close" class="icon" />
    </button>
  </div>
</template>

<style scoped>
.filter-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}

.lead {
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.filter-chip {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  height: var(--control-height);
  padding: 0 var(--space-2);
  border: var(--border-width) solid var(--color-accent);
  border-radius: var(--radius-pill);
  background: var(--color-accent-wash);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
}

.icon {
  --icon-size: var(--space-3);
}
</style>
