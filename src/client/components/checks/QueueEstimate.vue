<script setup lang="ts">
import { useQueueEstimate } from '@/composables/useQueueEstimate'

const estimate = useQueueEstimate()
</script>

<template>
  <div v-if="estimate" class="queue-estimate">
    <p class="total">{{ estimate.total }}</p>
    <p class="basis">{{ estimate.basis }}</p>
  </div>
</template>

<style scoped>
.queue-estimate {
  font-size: var(--font-size-sm);
}

.total {
  font-weight: var(--font-weight-medium);
}

.basis {
  color: var(--color-text-muted);
}
</style>
