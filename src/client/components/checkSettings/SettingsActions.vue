<script setup lang="ts">
import BaseButton from '@/components/common/BaseButton.vue'
import CalloutBox from '@/components/common/CalloutBox.vue'
import FieldErrors from '@/components/decision/FieldErrors.vue'

defineProps<{
  /** Whether the section holds unsaved input */
  dirty: boolean
  saving: boolean
  /** Whether somebody else saved these settings since the form was filled */
  conflict: boolean
  /** Failure of the last save, null without one */
  failure: string | null
  /** What is saved, such as "web hosts" */
  subject: string
}>()

defineEmits<{ discard: []; reload: [] }>()
</script>

<template>
  <CalloutBox v-if="conflict" tone="warning" role="alert">
    <p>
      Not saved: somebody else changed these settings since you opened them. Your input is still
      here. Load the saved settings to see theirs, this drops your input.
    </p>
    <template #actions>
      <BaseButton @click="$emit('reload')">Load saved settings</BaseButton>
    </template>
  </CalloutBox>
  <FieldErrors :messages="failure === null ? [] : [`Not saved: ${failure}`]" role="alert" />
  <div class="settings-actions">
    <span v-if="dirty" class="unsaved">Unsaved changes</span>
    <BaseButton v-if="dirty" :disabled="saving" @click="$emit('discard')">
      Discard changes
    </BaseButton>
    <BaseButton type="submit" variant="primary" :disabled="!dirty || saving">
      Save {{ subject }}
    </BaseButton>
  </div>
</template>

<style scoped>
.settings-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-2);
}

.unsaved {
  color: var(--color-warning);
  font-size: var(--font-size-sm);
}
</style>
