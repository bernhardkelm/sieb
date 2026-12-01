<script setup lang="ts">
import { computed } from 'vue'

import { WORK_KINDS } from '#core/openWork.ts'
import BaseButton from '@/components/common/BaseButton.vue'
import ChartCard from '@/components/home/ChartCard.vue'
import OpenWorkChart from '@/components/home/OpenWorkChart.vue'
import { upstreamSplit } from '@/components/home/waitingList'
import {
  countByKind,
  kindTotal,
  WORK_LABELS,
  type WorkFinding,
} from '@/components/home/workFinding'
import WorkLegend from '@/components/home/WorkLegend.vue'
import { trendDelta, trendPoints } from '@/components/home/workTrend'
import { useNow } from '@/composables/useNow'
import { formatCount, pluralize } from '@/format/count'
import { useHomeStore } from '@/stores/homeStore'

const props = defineProps<{
  work: WorkFinding[]
  /** Today as YYYY-MM-DD */
  today: string
}>()

const home = useHomeStore()
const now = useNow()

const counts = computed(() => countByKind(props.work))
const total = computed(() => kindTotal(counts.value))
const points = computed(() =>
  home.stats === null ? [] : trendPoints(home.stats.series, counts.value, now.value),
)
const delta = computed(() => trendDelta(points.value))
const legend = computed(() => {
  const { inTodo } = upstreamSplit(props.work, props.today)
  const reviews = inTodo > 0 ? { detail: `${formatCount(inTodo)} to review now` } : {}

  return WORK_KINDS.map((kind) => ({
    kind,
    label: WORK_LABELS[kind],
    value: counts.value[kind],
    ...(kind === 'upstream' ? reviews : {}),
  }))
})
</script>

<template>
  <ChartCard heading-id="home-open-work" title="Open work">
    <p class="headline">
      <span class="hero">{{ formatCount(total) }}</span>
      <span class="beside">
        {{ pluralize(total, 'finding still needs work', 'findings still need work') }}
        <span v-if="delta" class="delta" :class="{ good: delta.value < 0, bad: delta.value > 0 }">
          {{ delta.text }}
        </span>
      </span>
    </p>
    <OpenWorkChart v-if="points.length > 1" :points="points" />
    <p v-else-if="home.error !== null" class="note" role="alert">
      Could not load the history: {{ home.error }}
      <BaseButton variant="ghost" @click="home.refresh()">Retry</BaseButton>
    </p>
    <p v-else class="note">{{ home.loaded ? 'The trend starts with the next sync.' : '' }}</p>
    <WorkLegend :entries="legend" />
  </ChartCard>
</template>

<style scoped>
.headline {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.hero {
  font-size: var(--font-size-hero);
  font-weight: var(--font-weight-semibold);
  line-height: 1;
}

.beside {
  display: flex;
  flex-direction: column;
  color: var(--color-text-muted);
}

.delta {
  font-size: var(--font-size-sm);
}

.good {
  color: var(--color-success);
}

.bad {
  color: var(--color-danger);
}

.note {
  flex: 1;
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}
</style>
