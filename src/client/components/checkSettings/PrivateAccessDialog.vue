<script setup lang="ts">
import { computed } from 'vue'

import { isWildcardHost } from '#core/webHosts/webHostSyntax.ts'
import type { PrivateAccessQuestion } from '@/components/checkSettings/privateAccessQuestion'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import { privateAccessText } from '@/format/checkSettingsText'

const props = defineProps<{
  question: PrivateAccessQuestion | null
  busy: boolean
}>()

const open = defineModel<boolean>('open', { required: true })

defineEmits<{ confirm: [] }>()

const hosts = computed(() => props.question?.hosts ?? [])
</script>

<template>
  <ConfirmDialog
    v-model:open="open"
    title="Let private code leave through more hosts?"
    :description="privateAccessText(question?.source ?? null)"
    confirm-label="Allow and save"
    :busy="busy"
    @confirm="$emit('confirm')"
  >
    <ul v-if="hosts.length > 0" class="allowed">
      <li v-for="host in hosts" :key="host">
        <code>{{ host }}</code><template v-if="isWildcardHost(host)">, every subdomain</template>
      </li>
    </ul>
  </ConfirmDialog>
</template>

<style scoped>
.allowed {
  margin: 0;
  padding-left: var(--space-4);
}

code {
  font-family: var(--font-mono);
  overflow-wrap: anywhere;
}
</style>
