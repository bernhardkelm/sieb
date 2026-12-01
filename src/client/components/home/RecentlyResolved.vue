<script setup lang="ts">
import { computed } from 'vue'

import ImageName from '@/components/common/ImageName.vue'
import RelativeTime from '@/components/common/RelativeTime.vue'
import SectionHeading from '@/components/common/SectionHeading.vue'
import type { ResolvedEntry } from '@/components/home/resolvedList'
import AppIcon from '@/components/icons/AppIcon.vue'
import { countOf, formatCount } from '@/format/count'

const props = defineProps<{
  /** Latest first */
  entries: ResolvedEntry[]
}>()

const LIMIT = 6

const shown = computed(() => props.entries.slice(0, LIMIT))
const more = computed(() => props.entries.length - shown.value.length)
const total = computed(() => props.entries.reduce((sum, entry) => sum + entry.findings, 0))
</script>

<template>
  <section class="home-section" aria-labelledby="home-resolved">
    <SectionHeading
      id="home-resolved"
      :level="2"
      :count="total > 0 ? `${countOf(total, 'finding')} no longer found, last 7 days` : null"
    >
      Recently resolved
    </SectionHeading>
    <ul v-if="entries.length > 0" class="resolved">
      <li v-for="entry in shown" :key="entry.imageRef">
        <AppIcon name="check" class="done" />
        <span class="image"><ImageName :image-ref="entry.imageRef" /></span>
        <span class="gone">−{{ formatCount(entry.findings) }}</span>
        <span class="when"><RelativeTime :value="entry.resolvedAt" /></span>
      </li>
    </ul>
    <p v-else class="empty">No finding was resolved in the last 7 days.</p>
    <p v-if="more > 0" class="empty">and {{ countOf(more, 'more image') }}</p>
  </section>
</template>

<style scoped src="@/components/home/homeList.css"></style>

<style scoped>
.resolved {
  display: flex;
  flex-direction: column;
  gap: var(--space-1-5);
  margin: 0;
  padding: 0;
  list-style: none;
}

.resolved > li {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr) max-content max-content;
  align-items: baseline;
  gap: var(--space-2);
  font-size: var(--font-size-sm);
}

.done {
  --icon-size: var(--space-3);

  align-self: center;
  color: var(--color-success);
}

.when {
  color: var(--color-text-subtle);
}

.gone {
  color: var(--color-success);
  font-weight: var(--font-weight-medium);
  font-variant-numeric: tabular-nums;
}
</style>
