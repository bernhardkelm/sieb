<script setup lang="ts">
import { computed } from 'vue'

import type { CheckView } from '#core/check.ts'
import CheckChip from '@/components/checks/CheckChip.vue'
import CheckFinding from '@/components/checks/CheckFinding.vue'
import CheckLink from '@/components/checks/CheckLink.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import SectionHeading from '@/components/common/SectionHeading.vue'
import StatusDot from '@/components/common/StatusDot.vue'
import { cancelCheckLabel } from '@/format/cancelCheckLabel'
import { runningCountText } from '@/format/runningCountText'

const props = defineProps<{
  checks: CheckView[]
  /** Checks that may run at once */
  concurrency: number
  workerOnline: boolean
  paused: boolean
}>()

defineEmits<{ cancel: [check: CheckView] }>()

const idleText = computed(() => {
  if (props.paused) {
    return 'Nothing running. Queued checks wait until the pause ends.'
  }

  return props.workerOnline
    ? 'Nothing running, the worker picks up the next queued check.'
    : 'Nothing running. Queued checks wait until the worker polls again.'
})
</script>

<template>
  <section class="check-section" aria-labelledby="checks-running">
    <SectionHeading
      id="checks-running"
      :level="2"
      :count="runningCountText(checks.length, concurrency)"
    >
      Running
      <template #aside>
        <span class="worker" :class="{ online: workerOnline }" data-worker>
          <StatusDot :tone="workerOnline ? 'success' : 'warning'" />
          {{ workerOnline ? 'Worker online' : 'Worker offline' }}
        </span>
      </template>
    </SectionHeading>
    <ul v-if="checks.length > 0" class="items">
      <li v-for="check in checks" :key="check.id" class="item" :data-check-id="check.id">
        <CheckFinding :check="check" />
        <CheckLink :check-id="check.id" :vuln-id="check.vulnId" />
        <CheckChip :check="check" focusable />
        <span class="meta">
          <template v-if="check.escalates"
            >escalated from #{{ check.escalates.checkId }} ·
          </template>
          requested by {{ check.requestedBy }}
        </span>
        <BaseButton
          class="push"
          :aria-label="cancelCheckLabel(check)"
          @click="$emit('cancel', check)"
        >
          Cancel
        </BaseButton>
      </li>
    </ul>
    <p v-else class="none">
      {{ idleText }}
    </p>
  </section>
</template>

<style scoped src="@/components/checks/checkSection.css"></style>

<style scoped>
.worker {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  color: var(--color-warning);
}

.worker.online {
  color: var(--color-success);
}
</style>
