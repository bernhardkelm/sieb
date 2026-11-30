<script setup lang="ts">
import CalloutBox from '@/components/common/CalloutBox.vue'

defineProps<{
  /** Whether checks can read private images and source */
  privateAccess: boolean
}>()
</script>

<template>
  <CalloutBox v-if="privateAccess" tone="danger" role="note">
    <p>
      <strong>Private access is on.</strong> A check can read your private images and source code.
      Text in an image can steer Claude, and a steered Claude can send what it read to any host of
      this list, in the path or query of a request. Add a host only when you trust whoever operates
      it with your code.
    </p>
  </CalloutBox>
  <CalloutBox v-else tone="warning" role="note">
    <p>
      Text in an image can steer Claude, and a steered Claude can send what it read to any host of
      this list, in the path or query of a request. Keep the list short, and add a host only when
      you trust whoever operates it.
    </p>
  </CalloutBox>
</template>
