<script setup lang="ts">
import {
  ToastAction,
  ToastClose,
  ToastDescription,
  ToastRoot,
  ToastTitle,
  type ToastObject,
} from 'reka-ui'
import { ref } from 'vue'

import ToastCountdown from '@/components/common/ToastCountdown.vue'
import AppIcon from '@/components/icons/AppIcon.vue'
import { useToastFocusReturn } from '@/composables/useToastFocusReturn'

const props = defineProps<{
  toast: ToastObject
  /** Whether the close timers stand still */
  paused: boolean
}>()

defineEmits<{ pause: []; resume: [] }>()

const item = ref<HTMLElement | null>(null)

useToastFocusReturn(item, () => props.toast.open)
</script>

<template>
  <!-- as-child renders the root from this template, Reka moves class attrs off its scoped root -->
  <ToastRoot
    v-slot="{ duration }"
    :toast="toast"
    as-child
    @pause="$emit('pause')"
    @resume="$emit('resume')"
  >
    <li ref="item" class="toast" :class="toast.status">
      <div class="text">
        <ToastTitle class="title" />
        <ToastDescription v-if="toast.description" class="description" />
      </div>
      <ToastAction v-if="toast.actionProps" class="action" />
      <ToastClose class="close" aria-label="Dismiss notification">
        <AppIcon name="close" />
      </ToastClose>
      <ToastCountdown :key="toast.updateKey" :duration="duration" :paused="paused" />
    </li>
  </ToastRoot>
</template>

<style scoped>
.toast {
  --toast-bar-color: var(--color-border-strong);

  position: relative;
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius);
  background: var(--color-surface-raised);
  box-shadow: var(--shadow-md);
  color: var(--color-text);
  pointer-events: auto;
}

.toast.success {
  --toast-bar-color: var(--color-success);
}

.toast.error {
  --toast-bar-color: var(--color-danger);
}

.text {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: var(--space-0-5);
  min-width: 0;
}

.title {
  font-weight: var(--font-weight-medium);
}

.description {
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.action {
  align-self: center;
  height: var(--control-height);
  padding: 0 var(--space-2);
  border: var(--border-width) solid var(--color-border-strong);
  border-radius: var(--radius-sm);
  background: var(--color-surface);
  font-size: var(--font-size-sm);
  white-space: nowrap;
}

.action:hover {
  background: var(--color-hover);
}

.close {
  padding: 0 var(--space-1);
  border: 0;
  background: transparent;
  color: var(--color-text-subtle);
  line-height: 1;
}

.close:hover {
  color: var(--color-text);
}

@media (hover: none) and (pointer: coarse) {
  .close {
    min-width: var(--touch-target);
    min-height: var(--touch-target);
    margin: calc(-1 * var(--space-2)) calc(-1 * var(--space-3)) calc(-1 * var(--space-2)) 0;
  }
}
</style>
