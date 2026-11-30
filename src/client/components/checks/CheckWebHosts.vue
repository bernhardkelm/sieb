<script setup lang="ts">
import { computed } from 'vue'

import type { RunWebHosts } from '#core/checkRunSettings.ts'
import { settingSourceText, webHostsSummary } from '@/format/checkRunSettingsText'

const props = defineProps<{
  hosts: RunWebHosts
}>()

const added = computed(() => new Set(props.hosts.added))
const rest = computed(() => props.hosts.hosts.filter((host) => !added.value.has(host)))
const groups = computed(() =>
  [
    { label: 'Added to the built-in hosts', hosts: props.hosts.added },
    { label: 'Built-in, disabled', hosts: props.hosts.disabled },
    { label: 'Built-in', hosts: rest.value },
  ].filter((group) => group.hosts.length > 0),
)
</script>

<template>
  <details class="check-web-hosts">
    <summary class="summary">
      <span class="label">Web hosts</span>
      {{ webHostsSummary(hosts) }}
      <span class="source">{{ settingSourceText(hosts.source) }}</span>
    </summary>
    <div v-for="group in groups" :key="group.label" class="group">
      <span class="label">{{ group.label }}</span>
      <ul class="hosts">
        <li v-for="host in group.hosts" :key="host">{{ host }}</li>
      </ul>
    </div>
  </details>
</template>

<style scoped>
.check-web-hosts {
  font-size: var(--font-size-sm);
}

.summary {
  width: fit-content;
  cursor: pointer;
}

.label {
  color: var(--color-text-subtle);
  font-size: var(--font-size-xs);
}

.source {
  color: var(--color-text-subtle);
  font-size: var(--font-size-xs);
}

.group {
  margin-top: var(--space-2);
}

.hosts {
  margin: 0;
  padding: 0;
  columns: calc(var(--space-base) * 48);
  font-family: var(--font-mono);
  list-style: none;
  overflow-wrap: anywhere;
}
</style>
