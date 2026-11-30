<script setup lang="ts">
import { RouterLink } from 'vue-router'

import { useCheckRoute } from '@/composables/useCheckRoute'

defineProps<{
  checkId: number
  vulnId: string
}>()

const checkRoute = useCheckRoute()
</script>

<template>
  <RouterLink
    class="check-link"
    :to="checkRoute(checkId)"
    :data-check-link="checkId"
    :aria-label="`Open check #${checkId} of ${vulnId}`"
  >
    #{{ checkId }}
  </RouterLink>
</template>

<style scoped>
.check-link {
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
  font-variant-numeric: tabular-nums;
}
</style>
