<script setup lang="ts">
import { computed } from 'vue'

import type { CheckView } from '#core/check.ts'
import { useNow } from '@/composables/useNow'
import { limitReturnsText, pauseText } from '@/format/checkPauseText'
import { useChecksStore } from '@/stores/checksStore'

const props = defineProps<{
  check: CheckView
}>()

const checks = useChecksStore()
const now = useNow()

const texts = computed(() => {
  const returned = limitReturnsText(props.check.limitReturns)
  const paused =
    props.check.state === 'queued' && checks.pause !== null
      ? pauseText(checks.pause, now.value)
      : null

  return [paused, returned && `${returned[0]?.toUpperCase()}${returned.slice(1)}`].filter(Boolean)
})
</script>

<template>
  <p v-for="text in texts" :key="text ?? ''" class="check-wait">{{ text }}</p>
</template>

<style scoped>
.check-wait {
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}
</style>
