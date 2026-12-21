<script setup lang="ts">
import { ProgressIndicator, ProgressRoot } from 'reka-ui'
import { computed, onMounted, ref } from 'vue'

import BaseButton from '@/components/common/BaseButton.vue'
import type { BulkProgress } from '@/composables/useBulkProgress'
import {
  bulkProgressLabel,
  bulkProgressText,
  type BulkProgressWords,
} from '@/format/bulkProgressText'
import { formatCount } from '@/format/count'

const props = defineProps<{
  words: BulkProgressWords
  progress: Readonly<BulkProgress>
  stopping: boolean
}>()

defineEmits<{ stop: [] }>()

const stopButton = ref<InstanceType<typeof BaseButton> | null>(null)

const text = computed(() => bulkProgressText(props.words, props.progress, props.stopping))
const remaining = computed(() => 100 - (props.progress.done / props.progress.total) * 100)

/**
 * Names the progress bar for assistive technology.
 * @returns {string} - Such as "Accepting proposals"
 */
const valueLabel = (): string => bulkProgressLabel(props.words)

/**
 * Reads the progress as counts instead of a percentage.
 * @param {number | null | undefined} done - Proposals handled
 * @param {number} total - Proposals in all
 * @returns {string} - Such as "40 of 230"
 */
const valueText = (done: number | null | undefined, total: number): string =>
  `${formatCount(done ?? 0)} of ${formatCount(total)}`

onMounted(() => {
  ;(stopButton.value?.$el as HTMLButtonElement | undefined)?.focus()
})
</script>

<template>
  <div class="bulk-progress">
    <ProgressRoot
      class="track"
      :model-value="progress.done"
      :max="progress.total"
      :get-value-label="valueLabel"
      :get-value-text="valueText"
    >
      <ProgressIndicator class="bar" :style="{ transform: `translateX(-${remaining}%)` }" />
    </ProgressRoot>
    <p class="status" role="status">{{ text }}</p>
    <div class="actions">
      <BaseButton ref="stopButton" @click="$emit('stop')">Stop</BaseButton>
    </div>
  </div>
</template>

<style scoped>
.bulk-progress {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.track {
  position: relative;
  height: var(--space-1-5);
  overflow: hidden;
  border-radius: var(--radius-sm);
  background: var(--color-border);
}

.bar {
  width: 100%;
  height: 100%;
  background: var(--color-accent);
  transition: transform var(--duration-medium) var(--ease);
}

.status {
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.actions {
  display: flex;
  justify-content: flex-end;
}
</style>
