<script setup lang="ts">
import { DEFAULT_WEB_HOSTS } from '#core/webHosts/defaultWebHosts.ts'

defineProps<{
  /** Built-in hosts that are switched off */
  off: string[]
  disabled: boolean
}>()

defineEmits<{ toggle: [host: string, on: boolean] }>()
</script>

<template>
  <fieldset class="built-in-hosts" :disabled="disabled">
    <legend class="label">
      Built-in hosts, {{ DEFAULT_WEB_HOSTS.length - off.length }} of
      {{ DEFAULT_WEB_HOSTS.length }} on
    </legend>
    <label v-for="host in DEFAULT_WEB_HOSTS" :key="host" class="check">
      <input
        type="checkbox"
        :checked="!off.includes(host)"
        @change="$emit('toggle', host, ($event.target as HTMLInputElement).checked)"
      />
      <span class="host" :class="{ off: off.includes(host) }">{{ host }}</span>
    </label>
  </fieldset>
</template>

<style scoped>
.built-in-hosts {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, calc(var(--space-base) * 56)), 1fr));
  gap: 0 var(--space-4);
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

.label {
  margin-bottom: var(--space-1);
  padding: 0;
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
}

.check {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1-5);
  min-width: 0;
  min-height: var(--control-height);
}

.check input {
  flex: none;
  margin: 0;
  accent-color: var(--color-accent);
}

.host {
  min-width: 0;
  font-family: var(--font-mono);
  font-size: var(--font-size-sm);
  overflow-wrap: anywhere;
}

.off {
  color: var(--color-text-subtle);
  text-decoration: line-through;
}
</style>
