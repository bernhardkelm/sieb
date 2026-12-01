<script setup lang="ts">
import { computed } from 'vue'

import HintTooltip from '@/components/common/HintTooltip.vue'
import { sameCell } from '@/components/home/homeFilter'
import type { CellFilter, GridCell } from '@/components/home/workGrid'
import { countOf, formatCount } from '@/format/count'
import { EXPOSURE_FILTER_LABELS } from '@/format/labels'

const props = defineProps<{
  cell: GridCell
  /** Cell the lists are filtered to */
  selected: CellFilter | null
}>()

defineEmits<{ toggle: [] }>()

const pressed = computed(() => props.selected !== null && sameCell(props.cell, props.selected))
const text = computed(() => {
  const { row, exposure, count, kev } = props.cell
  const base = [
    countOf(count, 'finding'),
    row.label,
    ...(exposure === null ? [] : [EXPOSURE_FILTER_LABELS[exposure]]),
  ].join(', ')

  return kev ? `${base}, known exploited` : base
})
</script>

<template>
  <span v-if="cell.count === 0" class="cell empty">0</span>
  <HintTooltip v-else :text="text">
    <button
      type="button"
      class="cell"
      :class="[`step-${cell.step}`, { dimmed: selected !== null && !pressed }]"
      :aria-pressed="pressed"
      :aria-label="text"
      @click="$emit('toggle')"
    >
      {{ formatCount(cell.count) }}
      <span v-if="cell.kev" class="kev" aria-hidden="true">KEV</span>
    </button>
  </HintTooltip>
</template>

<style scoped>
.cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: var(--heat-cell-height);
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  font-weight: var(--font-weight-semibold);
  font-variant-numeric: tabular-nums;
  transition: opacity var(--duration-fast) var(--ease);
}

.empty {
  background: var(--color-severity-unknown-wash);
  color: var(--color-text-subtle);
  font-weight: var(--font-weight-regular);
}

.step-1 {
  background: var(--color-risk-1);
  color: var(--color-risk-1-ink);
}

.step-2 {
  background: var(--color-risk-2);
  color: var(--color-risk-2-ink);
}

.step-3 {
  background: var(--color-risk-3);
  color: var(--color-risk-3-ink);
}

.step-4 {
  background: var(--color-risk-4);
  color: var(--color-risk-4-ink);
}

.step-5 {
  background: var(--color-risk-5);
  color: var(--color-risk-5-ink);
}

button.cell:hover,
.cell[aria-pressed='true'] {
  box-shadow: inset 0 0 0 var(--border-width-strong) var(--color-text);
}

.dimmed {
  opacity: var(--opacity-disabled);
}

.kev {
  padding: 0 var(--space-1);
  border-radius: var(--radius-sm);
  background: var(--color-surface);
  color: var(--color-kev);
  font-size: var(--font-size-xs);
  line-height: var(--line-height-tight);
}
</style>
