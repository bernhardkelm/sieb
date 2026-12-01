<script setup lang="ts">
import SectionHeading from '@/components/common/SectionHeading.vue'

defineProps<{
  /** Element id of the heading */
  headingId: string
  title: string
}>()
</script>

<template>
  <section class="chart-card" :aria-labelledby="headingId">
    <SectionHeading :id="headingId" :level="2">{{ title }}</SectionHeading>
    <slot />
  </section>
</template>

<style scoped>
.chart-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
  padding: var(--space-3) var(--space-4);
  border: var(--border-width) solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
}
</style>
