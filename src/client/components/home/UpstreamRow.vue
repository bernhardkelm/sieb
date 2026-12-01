<script setup lang="ts">
import { RouterLink } from 'vue-router'

import ImageName from '@/components/common/ImageName.vue'
import RelativeTime from '@/components/common/RelativeTime.vue'
import DueDay from '@/components/home/DueDay.vue'
import type { WaitingEntry } from '@/components/home/waitingList'
import { countOf } from '@/format/count'
import { IMAGE_QUERY, ROUTE_NAMES } from '@/router/routeNames'

defineProps<{
  entry: WaitingEntry
  /** Today as YYYY-MM-DD */
  today: string
}>()
</script>

<template>
  <RouterLink
    class="upstream-row"
    :to="{ name: ROUTE_NAMES.IMAGES, query: { [IMAGE_QUERY]: entry.imageRef } }"
  >
    <span class="line">
      <span class="image"><ImageName :image-ref="entry.imageRef" /></span>
      <span class="review">
        <template v-if="entry.dueDay">
          review <DueDay :day="entry.dueDay" :today="today" calm />
        </template>
        <template v-else>no review date</template>
      </span>
    </span>
    <span class="waiting">Waits for {{ entry.waitingFor }}</span>
    <span class="meta">
      {{ countOf(entry.findings, 'finding') }} · decided <RelativeTime :value="entry.since" />
    </span>
  </RouterLink>
</template>

<style scoped>
.upstream-row {
  display: flex;
  flex-direction: column;
  gap: var(--space-0-5);
  padding: var(--space-2) var(--space-3);
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
  text-decoration: none;
}

.upstream-row:hover {
  background: var(--color-hover);
}

.upstream-row:focus-visible {
  outline-offset: calc(var(--border-width-strong) * -1);
}

.line {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  min-width: 0;
}

.image {
  min-width: 0;
  color: var(--color-text);
  font-size: var(--font-size-md);
}

.review {
  flex: none;
  margin-left: auto;
}

.waiting {
  overflow-wrap: anywhere;
}

.meta {
  color: var(--color-text-subtle);
  font-size: var(--font-size-xs);
}
</style>
