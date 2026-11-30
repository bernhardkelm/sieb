<script setup lang="ts">
import { ref } from 'vue'

import { MAX_WEB_HOST_LENGTH } from '#core/webHosts/webHostSyntax.ts'
import BaseButton from '@/components/common/BaseButton.vue'
import TextField from '@/components/common/TextField.vue'

defineProps<{
  errors: string[]
}>()

const emit = defineEmits<{ add: [] }>()

const model = defineModel<string>({ required: true })
const field = ref<InstanceType<typeof TextField> | null>(null)

/**
 * Asks to add the typed host and keeps the focus in the field for the next one.
 * @returns {void}
 */
const onAdd = (): void => {
  emit('add')
  field.value?.focus()
}

defineExpose({ focus: () => field.value?.focus() })
</script>

<template>
  <div class="add-host">
    <!-- Enter adds the host, the surrounding form would save the whole list -->
    <TextField
      ref="field"
      v-model="model"
      class="host-field"
      label="Add a host"
      placeholder="docs.vendor.org"
      hint="Public DNS name without scheme, port or path. *.vendor.org covers every subdomain, not vendor.org itself."
      mono
      :maxlength="MAX_WEB_HOST_LENGTH"
      :errors="errors"
      @keydown.enter.prevent="onAdd"
    />
    <BaseButton class="add" @click="onAdd">Add host</BaseButton>
  </div>
</template>

<style scoped>
.add-host {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: var(--space-2);
}

.host-field {
  flex: 1 1 calc(var(--space-base) * 60);
}

/* lines up with the input below its label */
.add {
  margin-top: calc(var(--font-size-sm) * var(--line-height-body) + var(--space-1));
}

@media (max-width: 639px) {
  .add {
    margin-top: 0;
  }
}
</style>
