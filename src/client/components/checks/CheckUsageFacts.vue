<script setup lang="ts">
import { computed } from 'vue'

import type { CheckUsage } from '#core/checkUsage.ts'
import FactItem from '@/components/common/FactItem.vue'
import FactList from '@/components/common/FactList.vue'
import SectionHeading from '@/components/common/SectionHeading.vue'
import { costText, usageText } from '@/format/checkResultText'
import { formatCount } from '@/format/count'

const props = defineProps<{
  usage: CheckUsage
}>()

const cost = computed(() => costText(props.usage.costUsd))
</script>

<template>
  <section class="section" aria-labelledby="check-usage">
    <SectionHeading id="check-usage">Usage</SectionHeading>
    <FactList>
      <FactItem v-if="usage.models?.length" label="Model">{{ usage.models.join(', ') }}</FactItem>
      <FactItem v-if="usage.turns > 0" label="Turns">{{ formatCount(usage.turns) }}</FactItem>
      <FactItem label="Tokens">{{ usageText(usage) }}</FactItem>
      <FactItem v-if="cost !== null" label="Cost">
        {{ cost }}
        <span class="estimate">API-equivalent estimate</span>
      </FactItem>
    </FactList>
  </section>
</template>

<style scoped src="@/components/layout/panelSection.css"></style>

<style scoped>
.estimate {
  color: var(--color-text-subtle);
  font-size: var(--font-size-xs);
}
</style>
