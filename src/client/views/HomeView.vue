<script setup lang="ts">
import { computed, onMounted } from 'vue'

import EmptyState from '@/components/common/EmptyState.vue'
import LoadState from '@/components/common/LoadState.vue'
import ComingUpCard from '@/components/home/ComingUpCard.vue'
import type { DueBucket } from '@/components/home/dueBucket'
import FilterChips from '@/components/home/FilterChips.vue'
import HomeDecided from '@/components/home/HomeDecided.vue'
import { isFiltered } from '@/components/home/homeFilter'
import HomeTodo from '@/components/home/HomeTodo.vue'
import OpenWorkCard from '@/components/home/OpenWorkCard.vue'
import RecentlyResolved from '@/components/home/RecentlyResolved.vue'
import UpstreamWaits from '@/components/home/UpstreamWaits.vue'
import type { CellFilter } from '@/components/home/workGrid'
import WorkGridCard from '@/components/home/WorkGridCard.vue'
import { useFilterReveal } from '@/composables/useFilterReveal'
import { useHomeFilter } from '@/composables/useHomeFilter'
import { useHomeWork } from '@/composables/useHomeWork'
import { useNarrowViewport } from '@/composables/useNarrowViewport'
import { useFindingsStore } from '@/stores/findingsStore'
import { useHomeStore } from '@/stores/homeStore'
import { useLabelsStore } from '@/stores/labelsStore'
import { useSyncStore } from '@/stores/syncStore'

const findings = useFindingsStore()
const labels = useLabelsStore()
const home = useHomeStore()
const sync = useSyncStore()
const narrow = useNarrowViewport()

const showExposure = computed(() => labels.showExposure)
const { filter, toggleCell, toggleDue } = useHomeFilter(showExposure)
const { today, work, todo, waiting, reviewsDue, resolved, summary } = useHomeWork(
  () => filter.value,
)
const { fromChart, fromChip } = useFilterReveal(narrow, {
  list: () => document.getElementById('home-main'),
  heading: () => document.getElementById('home-todo'),
  charts: () => document.getElementById('home-charts'),
})

const NARROW_LIMIT = 8

const filtered = computed(() => isFiltered(filter.value))
const neverSynced = computed(
  () => findings.items.length === 0 && sync.status !== null && sync.lastFinished === null,
)
// real DOM order instead of CSS order, so focus and reading order follow the layout
const sections = computed(() =>
  narrow.value ? (['todo', 'cards', 'side'] as const) : (['cards', 'todo', 'side'] as const),
)

/**
 * Filters by a grid cell.
 * @param {CellFilter} cell - Cell
 * @returns {Promise<void>}
 */
const pickCell = (cell: CellFilter): Promise<void> => fromChart(() => toggleCell(cell))

/**
 * Filters by a due column.
 * @param {DueBucket} bucket - Bucket of the column
 * @returns {Promise<void>}
 */
const pickDue = (bucket: DueBucket): Promise<void> => fromChart(() => toggleDue(bucket))

onMounted(() => {
  void findings.ensureLoaded()
  void home.ensureLoaded()
})
</script>

<template>
  <LoadState
    v-if="!findings.loaded || labels.pending"
    subject="findings"
    :error="findings.error"
    @retry="findings.refresh()"
  />
  <EmptyState v-else-if="neverSynced" title="No sync yet">
    Home fills once the first sync has read the findings of the cluster.
  </EmptyState>
  <div v-else class="home-view">
    <template v-for="section in sections" :key="section">
      <div v-if="section === 'cards'" id="home-charts" class="cards">
        <OpenWorkCard class="lead" :work="work" :today="today" />
        <WorkGridCard
          :work="work"
          :show-exposure="showExposure"
          :selected="filter.cell"
          @toggle="pickCell"
        />
        <ComingUpCard :work="work" :today="today" :selected="filter.due" @toggle="pickDue" />
      </div>
      <div v-else-if="section === 'todo'" id="home-main" class="main">
        <p v-if="narrow" class="summary">{{ summary }}</p>
        <FilterChips
          :filter="filter"
          :today="today"
          @toggle-cell="(cell) => fromChip(() => toggleCell(cell))"
          @toggle-due="(due) => fromChip(() => toggleDue(due))"
        />
        <HomeTodo
          :entries="todo"
          :today="today"
          :show-exposure="showExposure"
          :filtered="filtered"
          :limit="narrow ? NARROW_LIMIT : null"
        />
      </div>
      <div v-else class="side">
        <UpstreamWaits
          :entries="waiting"
          :in-todo="reviewsDue"
          :today="today"
          :filtered="filtered"
        />
        <RecentlyResolved :entries="resolved" />
        <HomeDecided />
      </div>
    </template>
  </div>
</template>

<style scoped src="@/components/home/homeView.css"></style>
