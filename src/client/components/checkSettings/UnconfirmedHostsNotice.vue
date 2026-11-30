<script setup lang="ts">
import BaseButton from '@/components/common/BaseButton.vue'
import CalloutBox from '@/components/common/CalloutBox.vue'

defineProps<{
  /** Own hosts left out of the claims, at least one */
  hosts: string[]
  busy: boolean
}>()

defineEmits<{ confirm: [] }>()
</script>

<template>
  <CalloutBox as="section" tone="warning" aria-label="Hosts not confirmed">
    <p>
      <strong>Not sent to checks:</strong> {{ hosts.join(', ') }}. Nobody confirmed these hosts
      while private access was on. The rest of the list applies.
    </p>
    <template #actions>
      <BaseButton :disabled="busy" @click="$emit('confirm')">Confirm hosts</BaseButton>
    </template>
  </CalloutBox>
</template>
