<script setup lang="ts">
import { ref } from 'vue'

import type { CheckPause } from '#core/usageLimit.ts'
import BaseButton from '@/components/common/BaseButton.vue'
import CalloutBox from '@/components/common/CalloutBox.vue'
import AppIcon from '@/components/icons/AppIcon.vue'
import { useNow } from '@/composables/useNow'
import { pauseDetail, pauseText } from '@/format/checkPauseText'
import { useChecksStore } from '@/stores/checksStore'
import { notifyError, notifySuccess } from '@/toast/toastManager'

defineProps<{
  pause: CheckPause
  /** Checks that still run during the pause */
  running: number
}>()

const checks = useChecksStore()
const now = useNow()
const resuming = ref(false)

/**
 * Ends the pause, with a toast either way.
 * @returns {Promise<void>} - Resolves once answered
 */
const resume = async (): Promise<void> => {
  if (resuming.value) {
    return
  }

  resuming.value = true

  try {
    await checks.resume()
    notifySuccess('Checks resumed', 'The worker takes the next check within a minute.')
  } catch (failure) {
    notifyError('Could not resume the checks', failure)
  } finally {
    resuming.value = false
  }
}
</script>

<template>
  <CalloutBox class="check-pause" as="section" tone="warning" aria-label="Checks paused">
    <p class="title" role="status"><AppIcon name="pause" /> {{ pauseText(pause, now) }}</p>
    <p>{{ pauseDetail(pause, running) }}</p>
    <template #actions>
      <BaseButton :aria-disabled="resuming" @click="resume">Resume now</BaseButton>
    </template>
  </CalloutBox>
</template>

<style scoped>
.title {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-weight: var(--font-weight-semibold);
}
</style>
