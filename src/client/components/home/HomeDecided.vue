<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

import { formatCount } from '@/format/count'
import { ROUTE_NAMES } from '@/router/routeNames'
import { useHomeStore } from '@/stores/homeStore'

const home = useHomeStore()
const stats = computed(() => home.stats?.current ?? null)
</script>

<template>
  <RouterLink v-if="stats" class="decided" :to="{ name: ROUTE_NAMES.DECISIONS }">
    {{ formatCount(stats.accepted) }} accepted · {{ formatCount(stats.notAffected) }} not affected
  </RouterLink>
</template>

<style scoped>
.decided {
  align-self: flex-start;
  color: var(--color-text-subtle);
  font-size: var(--font-size-sm);
  text-decoration: none;
}

.decided:hover {
  color: var(--color-accent);
}
</style>
