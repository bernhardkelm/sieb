<script setup lang="ts">
import { computed } from 'vue'

import { WORK_KINDS, type WorkKind } from '#core/openWork.ts'
import ChartCard from '@/components/home/ChartCard.vue'
import ChartTable from '@/components/home/ChartTable.vue'
import { dueColumns, type DueBucket } from '@/components/home/dueBucket'
import DueColumnButton from '@/components/home/DueColumnButton.vue'
import { countByKind, kindTotal, type WorkFinding } from '@/components/home/workFinding'
import WorkLegend from '@/components/home/WorkLegend.vue'

const props = defineProps<{
  work: WorkFinding[]
  /** Today as YYYY-MM-DD */
  today: string
  /** Column the lists are filtered to */
  selected: DueBucket | null
}>()

defineEmits<{ toggle: [bucket: DueBucket] }>()

const KIND_LABELS: Record<WorkKind, string> = {
  patch: 'Patch targets',
  upstream: 'Upstream reviews',
  undecided: 'Undecided',
}

const columns = computed(() => dueColumns(props.work, props.today))
const max = computed(() => Math.max(...columns.value.map(kindTotal)))
const totals = computed(() => countByKind(props.work))
const legend = computed(() =>
  WORK_KINDS.map((kind) => ({ kind, label: KIND_LABELS[kind], value: totals.value[kind] })),
)
const head = ['Due', ...WORK_KINDS.map((kind) => KIND_LABELS[kind])]
const rows = computed(() =>
  columns.value.map((column) => [column.label, ...WORK_KINDS.map((kind) => column[kind])]),
)
</script>

<template>
  <ChartCard heading-id="home-coming-up" title="Coming up">
    <div class="columns" role="group" aria-label="Findings by due week">
      <DueColumnButton
        v-for="column in columns"
        :key="column.bucket"
        :column="column"
        :max="max"
        :selected="selected"
        @toggle="$emit('toggle', column.bucket)"
      />
    </div>
    <ChartTable caption="Findings by due week" :head="head" :rows="rows" />
    <WorkLegend :entries="legend" />
  </ChartCard>
</template>

<style scoped>
.columns {
  display: flex;
  flex: 1;
  min-height: calc(var(--home-plot-height) * 1.25);
}
</style>
