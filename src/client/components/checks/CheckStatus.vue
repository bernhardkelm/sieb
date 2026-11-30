<script setup lang="ts">
import type { CheckDetail } from '#core/check.ts'
import CheckChip from '@/components/checks/CheckChip.vue'
import CheckWaitNote from '@/components/checks/CheckWaitNote.vue'
import RetryCheckButton from '@/components/checks/RetryCheckButton.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import { NO_FAILURE_REASON } from '@/format/checkText'
import { isOpenCheck } from '@/components/checks/checkLookup'

defineProps<{
  check: CheckDetail
}>()

defineEmits<{ cancel: [] }>()
</script>

<template>
  <div class="check-status">
    <div class="line">
      <CheckChip :check="check" :link="false" focusable />
      <RetryCheckButton :check="check" :latest="check.latest" />
      <BaseButton
        v-if="isOpenCheck(check)"
        :aria-label="`Cancel the ${check.state} check of ${check.vulnId}`"
        @click="$emit('cancel')"
      >
        Cancel
      </BaseButton>
    </div>
    <CheckWaitNote :check="check" />
    <p v-if="check.state === 'failed'" class="error">{{ check.error ?? NO_FAILURE_REASON }}</p>
    <p v-else-if="check.cancelReason" class="reason">{{ check.cancelReason }}</p>
  </div>
</template>

<style scoped>
.check-status {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}

.reason {
  color: var(--color-text-muted);
  overflow-wrap: anywhere;
}

.error {
  color: var(--color-danger);
  overflow-wrap: anywhere;
}
</style>
