<script setup lang="ts">
import type { LimitSignal } from '#core/checkUsage/limitSignal.ts'
import FactItem from '@/components/common/FactItem.vue'
import FactList from '@/components/common/FactList.vue'
import { useNow } from '@/composables/useNow'
import { capacityText, limitCountsText, limitHitText } from '@/format/limitSignalText'

defineProps<{
  signal: LimitSignal
}>()

const now = useNow()
</script>

<template>
  <FactList class="limit-facts">
    <FactItem label="Claude limit">
      {{ signal.last === null ? 'not reached in 30 days' : limitHitText(signal.last, now) }}
    </FactItem>
    <FactItem label="Reached in the last 7 days">{{ limitCountsText(signal.counts) }}</FactItem>
    <FactItem label="Checks per 5-hour window">{{ capacityText(signal.capacity) }}</FactItem>
  </FactList>
</template>
