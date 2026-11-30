<script setup lang="ts">
import { CHECK_SORT_COLUMNS, type CheckSortColumn } from '@/components/checks/checkSort'
import ListHeader from '@/components/list/ListHeader.vue'
import type { SortState } from '@/components/list/listSort'
import SortHeader from '@/components/list/SortHeader.vue'

defineProps<{
  sort: SortState<CheckSortColumn> | null
}>()

defineEmits<{ sort: [column: CheckSortColumn] }>()

interface HeaderCell {
  column: CheckSortColumn
  short?: string
  /** Hidden in narrow containers */
  optional?: boolean
}

const CELLS: HeaderCell[] = [
  { column: 'state' },
  { column: 'vulnId' },
  { column: 'image' },
  { column: 'outcome' },
  { column: 'tier', optional: true },
  { column: 'requestedBy', short: 'By', optional: true },
  { column: 'finishedAt' },
  { column: 'durationMs', optional: true },
]
</script>

<template>
  <ListHeader>
    <SortHeader
      v-for="cell in CELLS"
      :key="cell.column"
      :class="{ optional: cell.optional }"
      :column="cell.column"
      :short="cell.short"
      :columns="CHECK_SORT_COLUMNS"
      :sort="sort"
      @sort="$emit('sort', $event)"
    />
    <span aria-hidden="true" />
  </ListHeader>
</template>

<style scoped>
@container (max-width: 900px) {
  .optional {
    display: none;
  }
}
</style>
