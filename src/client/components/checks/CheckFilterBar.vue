<script setup lang="ts">
import { ref } from 'vue'

import { ENDED_CHECK_STATES, type EndedCheckState } from '#core/check.ts'
import {
  emptyCheckFilters,
  hasCheckFilters,
  type CheckFilters,
} from '@/components/checks/checkFilters'
import FilterBarShell from '@/components/filters/FilterBarShell.vue'
import type { FilterOption } from '@/components/filters/filterOption'
import FilterResetButton from '@/components/filters/FilterResetButton.vue'
import MultiSelectFilter from '@/components/filters/MultiSelectFilter.vue'
import ToggleFilter from '@/components/filters/ToggleFilter.vue'
import { CHECK_STATE_LABELS } from '@/format/checkText'

const filters = defineModel<CheckFilters>('filters', { required: true })

const STATE_OPTIONS: FilterOption<EndedCheckState>[] = ENDED_CHECK_STATES.map((value) => ({
  value,
  label: CHECK_STATE_LABELS[value],
}))

defineSlots<{
  /** View controls such as the sort menu, first */
  default?: () => unknown
}>()

const shell = ref<InstanceType<typeof FilterBarShell> | null>(null)

/**
 * Changes one filter.
 * @param {K} key - Filter name
 * @param {CheckFilters[K]} value - New value
 * @returns {void}
 */
const set = <K extends keyof CheckFilters>(key: K, value: CheckFilters[K]): void => {
  filters.value = { ...filters.value, [key]: value }
}

/**
 * Focuses the search input.
 * @returns {void}
 */
const focusSearch = (): void => {
  shell.value?.focusSearch()
}

defineExpose({ focusSearch })
</script>

<template>
  <FilterBarShell
    ref="shell"
    :q="filters.q"
    label="Search the check history"
    placeholder="Search CVE, image, #number"
    @update:q="set('q', $event)"
  >
    <slot />
    <MultiSelectFilter
      label="State"
      :options="STATE_OPTIONS"
      :model-value="filters.state"
      @update:model-value="set('state', $event)"
    />
    <ToggleFilter
      label="Mine"
      :model-value="filters.mine"
      @update:model-value="set('mine', $event)"
    />
    <FilterResetButton v-if="hasCheckFilters(filters)" @click="filters = emptyCheckFilters()" />
  </FilterBarShell>
</template>
