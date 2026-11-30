<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

import type { CheckView } from '#core/check.ts'
import ImageName from '@/components/common/ImageName.vue'
import { withQueryParam } from '@/router/queryParam'
import { FINDING_QUERY } from '@/router/routeNames'

const props = defineProps<{
  check: CheckView
}>()

const route = useRoute()
const findingRoute = computed(() => ({
  query: withQueryParam(route.query, FINDING_QUERY, String(props.check.findingId)),
}))
</script>

<template>
  <span class="check-finding">
    <RouterLink class="vuln-id" :to="findingRoute">{{ check.vulnId }}</RouterLink>
    <span class="image"><ImageName :image-ref="check.imageRef" /></span>
  </span>
</template>

<style scoped>
.check-finding {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--space-1) var(--space-2);
  min-width: 0;
}

.vuln-id {
  font-family: var(--font-mono);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
}

.image {
  min-width: 0;
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}
</style>
