<script setup lang="ts">
import { computed } from 'vue'

import type { CheckView } from '#core/check.ts'
import HintTooltip from '@/components/common/HintTooltip.vue'
import { proposalStateLabel } from '@/components/proposals/proposalText'
import VerdictChip from '@/components/proposals/VerdictChip.vue'
import { NO_FAILURE_REASON } from '@/format/checkText'

const props = defineProps<{
  /** Ended check */
  check: CheckView
}>()

const proposal = computed(() => {
  const { proposalVerdict: verdict, proposalState: state } = props.check

  return verdict === null || state === null
    ? null
    : { verdict, label: proposalStateLabel({ verdict, state }) }
})
const reason = computed(() =>
  props.check.state === 'failed'
    ? (props.check.error ?? NO_FAILURE_REASON)
    : props.check.cancelReason,
)
</script>

<template>
  <span class="check-outcome" data-panel-clip>
    <template v-if="proposal">
      <VerdictChip :verdict="proposal.verdict" />
      <span class="note">{{ proposal.label }}</span>
    </template>
    <HintTooltip v-else-if="reason !== null" :text="reason">
      <span class="note">{{ reason }}</span>
    </HintTooltip>
    <span v-else-if="check.state === 'done'" class="note">No proposal</span>
  </span>
</template>

<style scoped>
.check-outcome {
  display: flex;
  align-items: center;
  gap: var(--space-1-5);
  min-width: 0;
}

.note {
  min-width: 0;
  overflow: hidden;
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
