<script setup lang="ts">
import { computed } from 'vue'

import ChartCard from '@/components/home/ChartCard.vue'
import type { WorkFinding } from '@/components/home/workFinding'
import { gridColumns, workGrid, type CellFilter } from '@/components/home/workGrid'
import WorkGridCell from '@/components/home/WorkGridCell.vue'
import { EXPOSURE_FILTER_LABELS } from '@/format/labels'

const props = defineProps<{
  work: WorkFinding[]
  /** Off without exposure labels, the grid then has one column */
  showExposure: boolean
  /** Cell the lists are filtered to */
  selected: CellFilter | null
}>()

defineEmits<{ toggle: [cell: CellFilter] }>()

const columns = computed(() => gridColumns(props.work, props.showExposure))
const rows = computed(() => workGrid(props.work, props.showExposure))
const caption = computed(
  () => `Findings that still need work by severity${props.showExposure ? ' and exposure' : ''}`,
)
const meaning = computed(() =>
  props.showExposure ? 'more severe and more exposed' : 'more severe',
)
</script>

<template>
  <ChartCard heading-id="home-grid" title="Where it sits">
    <table class="grid">
      <caption class="visually-hidden">
        {{ caption }}
      </caption>
      <thead>
        <tr>
          <td />
          <th v-for="exposure in columns" :key="exposure ?? 'all'" scope="col">
            {{ exposure === null ? 'Findings' : EXPOSURE_FILTER_LABELS[exposure] }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="cells in rows" :key="cells[0]!.row.key">
          <th scope="row">{{ cells[0]!.row.label }}</th>
          <td v-for="cell in cells" :key="cell.exposure ?? 'all'">
            <WorkGridCell :cell="cell" :selected="selected" @toggle="$emit('toggle', cell)" />
          </td>
        </tr>
      </tbody>
    </table>
    <p v-if="work.length > 0" class="note">
      Stronger colour: {{ meaning }}. Pick a cell to filter the lists.
    </p>
  </ChartCard>
</template>

<style scoped>
.grid {
  width: 100%;
  border-collapse: separate;
  border-spacing: var(--mark-gap);
  table-layout: fixed;
}

td {
  padding: 0;
}

th {
  padding: 0 var(--space-1) var(--space-0-5);
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-regular);
}

th[scope='row'] {
  padding: 0 var(--space-1) 0 0;
  text-align: left;
}

.note {
  margin-top: auto;
  color: var(--color-text-subtle);
  font-size: var(--font-size-xs);
}
</style>
