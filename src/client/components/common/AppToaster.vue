<script setup lang="ts">
import { injectToastProviderContext, ToastViewport, useToastManager } from 'reka-ui'
import { computed } from 'vue'

import AppToast from '@/components/common/AppToast.vue'
import { useToastLift } from '@/composables/useToastLift'
import { useToastPause } from '@/composables/useToastPause'

const { toasts } = useToastManager()
const { viewport } = injectToastProviderContext()
const { paused, pause, resume } = useToastPause()
const lift = useToastLift(viewport, () => toasts.value.length > 0)

// mount order is screen order, Reka lists the newest first
const oldestFirst = computed(() => [...toasts.value].reverse())
</script>

<template>
  <AppToast
    v-for="item in oldestFirst"
    :key="item.id"
    :toast="item"
    :paused="paused"
    @pause="pause"
    @resume="resume"
  />
  <!-- as-child renders the viewport from this template, Reka moves class attrs off its scoped root -->
  <ToastViewport as-child>
    <ol class="viewport" :style="{ '--toast-lift': `${lift}px` }" />
  </ToastViewport>
</template>

<style scoped>
.viewport {
  position: fixed;
  right: 0;
  bottom: max(var(--nav-inset), var(--toast-lift));
  left: 0;
  z-index: var(--z-toast);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  width: min(var(--toast-width), 100%);
  margin: 0 auto;
  padding: var(--space-4);
  list-style: none;
  outline: none;
  pointer-events: none; /* the gaps let clicks through, the toasts take them */
}

@media (max-width: 639px) {
  .viewport {
    padding: var(--space-2);
  }
}
</style>
