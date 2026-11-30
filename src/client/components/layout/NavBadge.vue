<script setup lang="ts">
import AppIcon from '@/components/icons/AppIcon.vue'
import { formatCount } from '@/format/count'

withDefaults(
  defineProps<{
    count: number
    /** Why the counted work is paused, read out and marked with an icon, null while it is not */
    paused?: string | null
  }>(),
  { paused: null },
)
</script>

<template>
  <span class="nav-badge" :class="{ paused: paused !== null }" :title="paused ?? undefined">
    <AppIcon v-if="paused !== null" class="pause" name="pause" />
    <template v-if="count > 0">
      {{ formatCount(count) }}<span class="visually-hidden">&nbsp;open</span>
    </template>
    <span v-if="paused !== null" class="visually-hidden">&nbsp;{{ paused }}</span>
  </span>
</template>

<style scoped>
.nav-badge {
  min-width: calc(var(--space-base) * 5);
  padding: 0 var(--space-1-5);
  border-radius: var(--radius-pill);
  background: var(--color-accent);
  color: var(--color-on-accent);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-semibold);
  font-variant-numeric: tabular-nums;
  line-height: calc(var(--space-base) * 4.5);
  text-align: center;
  white-space: nowrap;
}

.paused {
  background: var(--color-warning);
  color: var(--paper);
}

.pause {
  --icon-size: calc(var(--space-base) * 3);

  display: inline-block;
  vertical-align: middle;
}

@media (max-width: 899px) {
  .nav-badge {
    min-width: calc(var(--space-base) * 4);
    padding: 0 var(--space-1);
    line-height: calc(var(--space-base) * 4);
  }
}
</style>
