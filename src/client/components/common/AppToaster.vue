<script setup lang="ts">
import { ToastViewport, useToastManager } from 'reka-ui'
import { computed } from 'vue'

import AppToast from '@/components/common/AppToast.vue'
import { useToastPause } from '@/composables/useToastPause'

const { toasts } = useToastManager()
const { paused, pause, resume } = useToastPause()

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
    <ol class="viewport" />
  </ToastViewport>
</template>

<style scoped>
.viewport {
  position: fixed;
  right: 0;
  bottom: var(--nav-inset);
  z-index: var(--z-toast);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  width: min(var(--toast-width), 100vw);
  margin: 0;
  padding: var(--space-4);
  list-style: none;
  outline: none;
}

@media (max-width: 639px) {
  .viewport {
    padding: var(--space-2);
  }
}
</style>
