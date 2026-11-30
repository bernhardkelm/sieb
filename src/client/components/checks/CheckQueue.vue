<script setup lang="ts">
import type { CheckView } from '#core/check.ts'
import CheckFinding from '@/components/checks/CheckFinding.vue'
import CheckLink from '@/components/checks/CheckLink.vue'
import QueueEstimate from '@/components/checks/QueueEstimate.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import HintTooltip from '@/components/common/HintTooltip.vue'
import RelativeTime from '@/components/common/RelativeTime.vue'
import SectionHeading from '@/components/common/SectionHeading.vue'
import { limitReturnsText } from '@/format/checkPauseText'

defineProps<{
  /** Queued checks in queue order */
  checks: CheckView[]
}>()

defineEmits<{ cancel: [check: CheckView] }>()
</script>

<template>
  <section class="check-section" aria-labelledby="checks-queue">
    <SectionHeading id="checks-queue" :level="2" :count="checks.length">Queue</SectionHeading>
    <p v-if="checks.length === 0" class="none">The queue is empty.</p>
    <ol v-else class="items queue">
      <li v-for="check in checks" :key="check.id" class="item" :data-check-id="check.id">
        <span class="position">{{ check.position ?? '?' }}.</span>
        <CheckFinding :check="check" />
        <CheckLink :check-id="check.id" :vuln-id="check.vulnId" />
        <span class="meta">
          <template v-if="check.limitReturns > 0">
            <HintTooltip :text="`${limitReturnsText(check.limitReturns)}`">
              <span aria-hidden="true">returned {{ check.limitReturns }}×</span>
            </HintTooltip>
            <span class="visually-hidden">{{ limitReturnsText(check.limitReturns) }}</span>
            ·
          </template>
          <template v-if="check.escalates"
            >escalated from #{{ check.escalates.checkId }} ·
          </template>
          requested by {{ check.requestedBy }} · <RelativeTime :value="check.createdAt" />
        </span>
        <BaseButton
          class="push"
          :aria-label="`Cancel the queued check of ${check.vulnId}`"
          @click="$emit('cancel', check)"
        >
          Cancel
        </BaseButton>
      </li>
    </ol>
    <QueueEstimate v-if="checks.length > 0" />
  </section>
</template>

<style scoped src="@/components/checks/checkSection.css"></style>

<style scoped>
/* a long queue scrolls in its box, so the history below stays near */
.queue {
  max-height: calc(var(--space-base) * 70);
  overflow-y: auto;
}

.position {
  min-width: var(--count-width);
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
  font-variant-numeric: tabular-nums;
}

@media (min-width: 900px) {
  .item {
    flex-wrap: nowrap;
  }

  .item :deep(.check-finding) {
    flex: 0 1 auto;
    flex-wrap: nowrap;
  }

  .item :deep(.vuln-id),
  .item :deep(.check-link) {
    flex: none;
  }

  .meta {
    flex: 1 1000 auto;
    min-width: calc(var(--space-base) * 20);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .push {
    flex: none;
  }
}
</style>
