<script setup lang="ts">
import { computed, ref } from 'vue'

import type { CheckView } from '#core/check.ts'
import CheckFilterBar from '@/components/checks/CheckFilterBar.vue'
import { emptyCheckFilters, type CheckFilters } from '@/components/checks/checkFilters'
import CheckHistorySummary from '@/components/checks/CheckHistorySummary.vue'
import CheckList from '@/components/checks/CheckList.vue'
import { CHECK_SORT_COLUMNS } from '@/components/checks/checkSort'
import BaseButton from '@/components/common/BaseButton.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadState from '@/components/common/LoadState.vue'
import ViewToolbar from '@/components/layout/ViewToolbar.vue'
import SortMenu from '@/components/list/SortMenu.vue'
import type { CheckSort } from '@/composables/useCheckRows'
import { useCheckHistoryStore } from '@/stores/checkHistoryStore'
import { useChecksStore } from '@/stores/checksStore'

defineProps<{
  /** Ended checks passing the filters, in the sort order */
  rows: CheckView[]
  sort: CheckSort
  currentKey: string | null
}>()

defineEmits<{ select: [key: string]; resetSort: [] }>()

const filters = defineModel<CheckFilters>('filters', { required: true })

const history = useCheckHistoryStore()
const checks = useChecksStore()
const filterBar = ref<InstanceType<typeof CheckFilterBar> | null>(null)
const missing = computed(() => (history.complete ? null : history.error))

/**
 * Focuses the search input.
 * @returns {void}
 */
const focusSearch = (): void => {
  filterBar.value?.focusSearch()
}

defineExpose({ focusSearch })
</script>

<template>
  <section class="check-history" aria-labelledby="checks-history">
    <h2 id="checks-history" class="visually-hidden">History</h2>
    <ViewToolbar>
      <CheckFilterBar ref="filterBar" v-model:filters="filters">
        <SortMenu :columns="CHECK_SORT_COLUMNS" :sort="sort.sort.value" @change="sort.set" />
      </CheckFilterBar>
    </ViewToolbar>
    <LoadState
      v-if="!history.loaded"
      subject="the check history"
      :error="history.error"
      @retry="history.refresh()"
    />
    <EmptyState v-else-if="history.items.length === 0" title="No finished checks yet">
      Checks are listed here once they ended.
    </EmptyState>
    <template v-else>
      <CheckHistorySummary
        :shown="rows.length"
        :total="history.items.length"
        :retention-days="checks.retentionDays"
        :sort-label="sort.label.value"
        :error="missing"
        @reset-sort="$emit('resetSort')"
        @retry="history.refresh()"
      />
      <EmptyState v-if="rows.length === 0" title="No matches">
        No checks match these filters.
        <template #actions>
          <BaseButton variant="ghost" @click="filters = emptyCheckFilters()">
            Reset filters
          </BaseButton>
        </template>
      </EmptyState>
      <CheckList
        v-else
        :checks="rows"
        :current-key="currentKey"
        :sort="sort.sort.value"
        @select="$emit('select', $event)"
        @sort="sort.toggle"
      />
    </template>
  </section>
</template>

<style scoped>
.check-history {
  border-top: var(--border-width) solid var(--color-border);
}
</style>
