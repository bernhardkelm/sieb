<script setup lang="ts">
import { computed, ref } from 'vue'

import type { ProposalInboxItem } from '#core/inbox/inboxItem.ts'
import BaseButton from '@/components/common/BaseButton.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import CalloutBox from '@/components/common/CalloutBox.vue'
import { isBulkAcceptable } from '@/components/inbox/inboxBulkTargets'
import { inconclusiveNote, outdatedWarning } from '@/format/bulkProposalText'
import { countOf } from '@/format/count'

const props = defineProps<{
  /** Checked proposals, the skipped ones included */
  proposals: readonly ProposalInboxItem[]
  busy: boolean
}>()

const open = defineModel<boolean>('open', { required: true })

defineEmits<{ confirm: [] }>()

const confirmButton = ref<InstanceType<typeof BaseButton> | null>(null)

const acceptable = computed(() => props.proposals.filter(isBulkAcceptable))
const warning = computed(() =>
  outdatedWarning(acceptable.value.filter((item) => item.outdated).length),
)
const skipNote = computed(() => inconclusiveNote(props.proposals.length - acceptable.value.length))

/**
 * Focuses the confirm button instead of the close button when the dialog opens.
 * @param {Event} event - Auto focus event of the dialog
 * @returns {void}
 */
const onOpenAutoFocus = (event: Event): void => {
  event.preventDefault()
  ;(confirmButton.value?.$el as HTMLButtonElement | undefined)?.focus()
}
</script>

<template>
  <BaseDialog
    v-model:open="open"
    :title="`Accept ${countOf(acceptable.length, 'proposal')}?`"
    description="Each one becomes its decision as Claude proposed it, without edits. If a decision on a target changes while this dialog is open, its proposal is skipped."
    @open-auto-focus="onOpenAutoFocus"
  >
    <CalloutBox v-if="warning" as="p" tone="warning" role="alert">
      {{ warning }}
    </CalloutBox>
    <p v-if="skipNote" class="skip-note">{{ skipNote }}</p>
    <div class="actions">
      <BaseButton :disabled="busy" @click="open = false">Cancel</BaseButton>
      <BaseButton ref="confirmButton" variant="primary" :disabled="busy" @click="$emit('confirm')">
        Accept {{ acceptable.length }}
      </BaseButton>
    </div>
  </BaseDialog>
</template>

<style scoped>
.skip-note {
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--space-2);
}
</style>
