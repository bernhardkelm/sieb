<script setup lang="ts">
import CalloutBox from '@/components/common/CalloutBox.vue'

defineProps<{
  hosts: string[]
}>()
</script>

<template>
  <CalloutBox v-if="hosts.length > 0" tone="danger" role="note">
    <p>
      <strong>Wildcard {{ hosts.length === 1 ? 'host' : 'hosts' }}:</strong>{{ ' ' }}
      <code>{{ hosts.join(', ') }}</code> allows every name below it, also ones that do not exist
      yet. Whoever can create a subdomain there, such as a customer of the operator, can receive
      what Claude sends. Enter the exact host where you can.
    </p>
  </CalloutBox>
</template>

<style scoped>
code {
  font-family: var(--font-mono);
  overflow-wrap: anywhere;
}
</style>
