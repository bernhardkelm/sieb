<script setup lang="ts" generic="T extends string">
import { useId } from 'vue'

import FieldErrors from '@/components/decision/FieldErrors.vue'

defineProps<{
  label: string
  options: { value: T; label: string }[]
  /** Messages shown below the field, a non-empty list marks it invalid */
  errors?: string[]
  /** Shows the label to screen readers only, for a field a column header names */
  labelHidden?: boolean
}>()

const model = defineModel<T>({ required: true })
const id = useId()
</script>

<template>
  <div class="select-field">
    <label :for="id" :class="labelHidden ? 'visually-hidden' : 'label'">{{ label }}</label>
    <select
      :id="id"
      v-model="model"
      class="select"
      :aria-invalid="(errors ?? []).length > 0 || undefined"
      :aria-describedby="(errors ?? []).length > 0 ? `${id}-error` : undefined"
    >
      <option v-for="option in options" :key="option.value" :value="option.value">
        {{ option.label }}
      </option>
    </select>
    <FieldErrors :id="`${id}-error`" :messages="errors ?? []" />
  </div>
</template>

<style scoped>
.select-field {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
}

.label {
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
}

.select {
  height: var(--control-height);
  min-width: 0;
  padding: 0 var(--space-1);
  border: var(--border-width) solid var(--color-border-strong);
  border-radius: var(--radius);
  background: var(--color-surface);
  color: inherit;
  font: inherit;
}

.select[aria-invalid='true'] {
  border-color: var(--color-danger);
}
</style>
