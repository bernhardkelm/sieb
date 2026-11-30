<script setup lang="ts">
import type { CheckView } from '#core/check.ts'
import CheckOutcome from '@/components/checks/CheckOutcome.vue'
import RetryCheckButton from '@/components/checks/RetryCheckButton.vue'
import BaseChip from '@/components/chips/BaseChip.vue'
import { CHECK_STATE_LOOKS } from '@/components/chips/chipTones'
import ImageName from '@/components/common/ImageName.vue'
import RelativeTime from '@/components/common/RelativeTime.vue'
import ListRow from '@/components/list/ListRow.vue'
import { CHECK_STATE_LABELS, formatElapsed } from '@/format/checkText'
import { SHORT_TIER_LABELS } from '@/format/checkTierText'

defineProps<{
  /** Ended check */
  check: CheckView
  current: boolean
}>()

defineEmits<{ select: [] }>()
</script>

<template>
  <ListRow class="check-row" :current="current" :data-check-id="check.id" @click="$emit('select')">
    <span class="state">
      <BaseChip
        :tone="CHECK_STATE_LOOKS[check.state].tone"
        :variant="CHECK_STATE_LOOKS[check.state].variant"
        >{{ CHECK_STATE_LABELS[check.state] }}</BaseChip
      >
    </span>
    <span class="vuln-id">{{ check.vulnId }}</span>
    <span class="image"><ImageName :image-ref="check.imageRef" /></span>
    <CheckOutcome class="outcome" :check="check" />
    <span class="tier optional">{{
      check.tier === null ? '' : SHORT_TIER_LABELS[check.tier]
    }}</span>
    <span class="requester optional">{{ check.requestedBy }}</span>
    <span class="ended"><RelativeTime :value="check.finishedAt" /></span>
    <span class="duration optional">{{
      check.durationMs === null ? '' : formatElapsed(check.durationMs)
    }}</span>
    <span class="action"><RetryCheckButton :check="check" tabindex="-1" /></span>
  </ListRow>
</template>

<style scoped src="@/components/checks/checkRow.css"></style>
