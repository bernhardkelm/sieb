<script setup lang="ts">
import type { OwnWebHost } from '#core/checkSettings.ts'
import { isWildcardHost } from '#core/webHosts/webHostSyntax.ts'
import BaseChip from '@/components/chips/BaseChip.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import RelativeTime from '@/components/common/RelativeTime.vue'
import FieldErrors from '@/components/decision/FieldErrors.vue'

const props = defineProps<{
  hosts: string[]
  /** Hosts as stored, with who added them */
  stored: OwnWebHost[]
  /** Stored hosts that are left out of the claims */
  unconfirmed: string[]
  /** Message per host that may not be saved */
  errors: Record<string, string>
  disabled: boolean
}>()

defineEmits<{ remove: [host: string] }>()

/**
 * Returns the stored facts of a host.
 * @param {string} host - Host
 * @returns {OwnWebHost | undefined} - Facts, undefined for an unsaved host
 */
const storedHost = (host: string): OwnWebHost | undefined =>
  props.stored.find((candidate) => candidate.host === host)
</script>

<template>
  <ul v-if="hosts.length > 0" class="own-hosts" aria-label="Own hosts">
    <li v-for="host in hosts" :key="host" class="item">
      <span class="host">{{ host }}</span>
      <BaseChip v-if="isWildcardHost(host)" tone="danger">Wildcard</BaseChip>
      <BaseChip v-if="unconfirmed.includes(host)" tone="warning">Not confirmed</BaseChip>
      <span class="meta">
        <template v-if="storedHost(host)">
          {{ storedHost(host)?.addedBy }},
          <RelativeTime :value="storedHost(host)?.addedAt ?? null" />
        </template>
        <template v-else>not saved yet</template>
      </span>
      <BaseButton
        class="remove"
        variant="ghost"
        :disabled="disabled"
        :aria-label="`Remove ${host}`"
        @click="$emit('remove', host)"
      >
        Remove
      </BaseButton>
      <FieldErrors class="error" :messages="errors[host] ? [errors[host]] : []" />
    </li>
  </ul>
  <p v-else class="none">None, only the built-in hosts below.</p>
</template>

<style scoped>
.own-hosts {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  border: var(--border-width) solid var(--color-border);
  border-radius: var(--radius);
  list-style: none;
}

.item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1) var(--space-2);
  padding: var(--space-1-5) var(--space-3);
}

.item + .item {
  border-top: var(--border-width) solid var(--color-border);
}

.host {
  min-width: 0;
  font-family: var(--font-mono);
  overflow-wrap: anywhere;
}

.meta,
.none {
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.remove {
  margin-left: auto;
}

.error {
  flex-basis: 100%;
}
</style>
