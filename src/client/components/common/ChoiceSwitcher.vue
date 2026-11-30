<script setup lang="ts" generic="T extends string">
import { ToggleGroupItem, ToggleGroupRoot } from 'reka-ui'

const props = defineProps<{
  /** Accessible name of the group */
  label: string
  value: T
  options: readonly { value: T; label: string; description?: string }[]
}>()

const emit = defineEmits<{ select: [value: T] }>()

/**
 * Emits a selected option; a click on the active item deselects in Reka, which keeps the choice.
 * @param {unknown} value - Selected value, undefined when the active item was clicked again
 * @returns {void}
 */
const onSelect = (value: unknown): void => {
  const option = props.options.find((candidate) => candidate.value === value)

  if (option) {
    emit('select', option.value)
  }
}
</script>

<template>
  <ToggleGroupRoot
    class="choice-switcher"
    type="single"
    :aria-label="label"
    :model-value="value"
    @update:model-value="onSelect"
  >
    <ToggleGroupItem
      v-for="option in options"
      :key="option.value"
      class="item"
      :value="option.value"
      :aria-label="option.description"
    >
      {{ option.label }}
    </ToggleGroupItem>
  </ToggleGroupRoot>
</template>

<style scoped>
.choice-switcher {
  display: inline-flex;
  gap: var(--space-0-5);
}

.item {
  min-width: var(--range-item-size, var(--chip-height));
  height: var(--range-item-size, var(--chip-height));
  padding: 0 var(--space-1);
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-subtle);
  font-size: var(--font-size-xs);
  font-variant-numeric: tabular-nums;
}

.item:hover {
  color: var(--color-text);
}

.item[aria-pressed='true'] {
  background: var(--color-hover);
  color: var(--color-text);
}

@media (hover: none) and (pointer: coarse) {
  .item {
    height: var(--range-item-size, var(--control-height));
    padding: 0 var(--space-2);
  }
}
</style>
