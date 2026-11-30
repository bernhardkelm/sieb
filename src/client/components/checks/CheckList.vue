<script setup lang="ts">
import type { CheckView } from '#core/check.ts'
import CheckListHeader from '@/components/checks/CheckListHeader.vue'
import CheckRow from '@/components/checks/CheckRow.vue'
import type { CheckSortColumn } from '@/components/checks/checkSort'
import DenseList from '@/components/list/DenseList.vue'
import type { SortState } from '@/components/list/listSort'
import { rowEstimate } from '@/components/list/virtualRows'
import { checkRowKey } from '@/keyboard/rowKey'

defineProps<{
  checks: CheckView[]
  currentKey: string | null
  sort: SortState<CheckSortColumn> | null
}>()

defineEmits<{
  select: [key: string]
  sort: [column: CheckSortColumn]
}>()

/**
 * Returns the virtualizer key of a check row, its row key as the cursor uses it.
 * @param {CheckView} check - Check
 * @returns {string} - Row key
 */
const keyOf = (check: CheckView): string => checkRowKey(check.id)

/**
 * Estimates the height of a check row until it is measured.
 * @param {CheckView} _check - Check
 * @param {boolean} narrow - Whether the row wraps to two lines
 * @returns {number} - Height in px
 */
const estimate = (_check: CheckView, narrow: boolean): number => rowEstimate(narrow)
</script>

<template>
  <div class="check-list">
    <DenseList
      class="columns"
      label="Check history"
      kind="treegrid"
      :items="checks"
      :key-of="keyOf"
      :estimate="estimate"
      :pinned="currentKey"
    >
      <template #header>
        <CheckListHeader :sort="sort" @sort="$emit('sort', $event)" />
      </template>
      <template #default="{ item, attrs, measure }">
        <CheckRow
          :ref="measure"
          v-bind="attrs"
          :check="item"
          :current="currentKey === keyOf(item)"
          :data-row-key="keyOf(item)"
          @select="$emit('select', keyOf(item))"
        />
      </template>
    </DenseList>
  </div>
</template>

<style scoped>
.check-list {
  container-type: inline-size;
}

/* state, CVE, image, outcome, tier, requester, end, duration, retry */
.columns {
  --row-columns: calc(var(--space-base) * 18) var(--col-vuln-id) var(--col-image) minmax(0, 1fr)
    calc(var(--space-base) * 15) calc(var(--space-base) * 20) calc(var(--space-base) * 18)
    calc(var(--space-base) * 16) calc(var(--space-base) * 14);
}

@container (max-width: 900px) {
  .columns {
    --row-columns: calc(var(--space-base) * 18) var(--col-vuln-id) var(--col-image-mid)
      minmax(0, 1fr) calc(var(--space-base) * 16) calc(var(--space-base) * 14);
  }
}
</style>
