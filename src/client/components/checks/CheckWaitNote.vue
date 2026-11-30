<script setup lang="ts">
import { computed } from 'vue'

import type { CheckView } from '#core/check.ts'
import { useNow } from '@/composables/useNow'
import { pauseText } from '@/format/checkPauseText'
import { checkReturnsTexts } from '@/format/checkReturnsText'
import { useChecksStore } from '@/stores/checksStore'

const props = defineProps<{
  check: CheckView
}>()

const checks = useChecksStore()
const now = useNow()

const texts = computed(() => {
  const returned = checkReturnsTexts(props.check).map(
    (text) => `${text[0]?.toUpperCase()}${text.slice(1)}`,
  )

  return props.check.state === 'queued' && checks.pause !== null
    ? [pauseText(checks.pause, now.value), ...returned]
    : returned
})
</script>

<template>
  <p v-for="text in texts" :key="text" class="check-wait">{{ text }}</p>
</template>

<style scoped>
.check-wait {
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}
</style>
