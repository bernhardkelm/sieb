<script setup lang="ts">
import type { CheckDetail } from '#core/check.ts'
import FactItem from '@/components/common/FactItem.vue'
import FactList from '@/components/common/FactList.vue'
import RelativeTime from '@/components/common/RelativeTime.vue'
import SectionHeading from '@/components/common/SectionHeading.vue'
import { formatElapsed } from '@/format/checkText'

defineProps<{
  check: CheckDetail
}>()
</script>

<template>
  <section class="section" aria-labelledby="check-run">
    <SectionHeading id="check-run">Run</SectionHeading>
    <FactList layout="grid">
      <FactItem label="Requested by">{{ check.requestedBy }}</FactItem>
      <FactItem label="Queued"><RelativeTime :value="check.createdAt" /></FactItem>
      <FactItem label="Started">
        <RelativeTime :value="check.startedAt" fallback="not started" />
      </FactItem>
      <FactItem label="Ended">
        <RelativeTime :value="check.finishedAt" fallback="not ended" />
      </FactItem>
      <FactItem v-if="check.durationMs !== null" label="Duration">
        {{ formatElapsed(check.durationMs) }}
      </FactItem>
    </FactList>
  </section>
</template>

<style scoped src="@/components/layout/panelSection.css"></style>
