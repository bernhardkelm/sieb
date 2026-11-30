<script setup lang="ts">
import { computed } from 'vue'

import type { CheckView } from '#core/check.ts'
import CheckChip from '@/components/checks/CheckChip.vue'
import CheckFinding from '@/components/checks/CheckFinding.vue'
import CheckLink from '@/components/checks/CheckLink.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import SectionHeading from '@/components/common/SectionHeading.vue'
import StatusDot from '@/components/common/StatusDot.vue'

const props = defineProps<{
  check: CheckView | null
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
    <SectionHeading id="checks-running" :level="2">
      Running
      <template #aside>
        <span class="worker" :class="{ online: workerOnline }" data-worker>
          <StatusDot :tone="workerOnline ? 'success' : 'warning'" />
          {{ workerOnline ? 'Worker online' : 'Worker offline' }}
        </span>
      </template>
    </SectionHeading>
    <div v-if="check" class="items">
      <div class="item">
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
          :aria-label="`Cancel the running check of ${check.vulnId}`"
          @click="$emit('cancel', check)"
        >
          Cancel
        </BaseButton>
      </div>
    </div>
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
