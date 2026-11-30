<script setup lang="ts">
import { computed } from 'vue'

import BaseButton from '@/components/common/BaseButton.vue'
import ListSummary from '@/components/list/ListSummary.vue'
import { countOf, formatCount } from '@/format/count'

const props = defineProps<{
  /** Checks passing the filters */
  shown: number
  /** Checks in the loaded history */
  total: number
  retentionDays: number | null
  sortLabel: string | null
  /** Failure of the last load while older checks are missing, null otherwise */
  error: string | null
}>()

defineEmits<{ resetSort: []; retry: [] }>()

const count = computed(() =>
  props.shown === props.total
    ? countOf(props.total, 'ended check')
    : `${formatCount(props.shown)} of ${countOf(props.total, 'ended check')}`,
)
</script>

<template>
  <ListSummary :sort-label="sortLabel" @reset-sort="$emit('resetSort')">
    <span>{{ count }}</span>
    <span v-if="retentionDays !== null"> · kept for {{ retentionDays }} days</span>
    <span v-if="error !== null" class="error">
      · older checks could not be loaded: {{ error }}</span
    >
    <template v-if="error !== null" #actions>
      <BaseButton variant="ghost" @click="$emit('retry')">Retry</BaseButton>
    </template>
  </ListSummary>
</template>

<style scoped>
.error {
  color: var(--color-danger);
}
</style>
