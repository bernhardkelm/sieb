<script setup lang="ts">
import { computed } from 'vue'

import type { CheckDetail } from '#core/check.ts'
import FactItem from '@/components/common/FactItem.vue'
import FactList from '@/components/common/FactList.vue'
import SectionHeading from '@/components/common/SectionHeading.vue'
import { checkedSourceText } from '@/format/checkedSourceText'

const props = defineProps<{
  check: CheckDetail
}>()

const source = computed(() => (props.check.source ? checkedSourceText(props.check.source) : null))
const shown = computed(() => props.check.pulledImages.length > 0 || source.value !== null)
</script>

<template>
  <section v-if="shown" class="section" aria-labelledby="check-workspace">
    <SectionHeading id="check-workspace">What was checked</SectionHeading>
    <FactList class="facts">
      <FactItem v-for="image in check.pulledImages" :key="image.digest" label="Image">
        <span class="value">
          <template v-if="image.tag !== null">{{ image.tag }}</template>
          <span class="digest">{{ image.digest }}</span>
        </span>
      </FactItem>
      <FactItem v-if="source !== null" label="Source">
        <span class="value">{{ source }}</span>
      </FactItem>
      <FactItem v-if="check.source?.revision" label="Commit">
        <span class="value digest">{{ check.source.revision }}</span>
      </FactItem>
    </FactList>
  </section>
</template>

<style scoped src="@/components/layout/panelSection.css"></style>

<style scoped>
.facts {
  flex-direction: column;
  flex-wrap: nowrap;
}

.value {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--space-2);
  font-family: var(--font-mono);
  overflow-wrap: anywhere;
}

.digest {
  min-width: 0;
  color: var(--color-text-muted);
}
</style>
