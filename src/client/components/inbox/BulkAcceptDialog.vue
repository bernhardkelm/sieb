<script setup lang="ts">
import { computed, ref } from 'vue'

import type { ProposalInboxItem } from '#core/inbox/inboxItem.ts'
import BaseButton from '@/components/common/BaseButton.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import CalloutBox from '@/components/common/CalloutBox.vue'
import BulkProgressPanel from '@/components/common/BulkProgressPanel.vue'
import { isBulkAcceptable } from '@/components/inbox/inboxBulkTargets'
import type { BulkProgress } from '@/composables/useBulkProgress'
import { inconclusiveNote, outdatedWarning } from '@/format/bulkProposalText'
import { countOf } from '@/format/count'

const props = defineProps<{
  /** Checked proposals, the skipped ones included */
  proposals: readonly ProposalInboxItem[]
  /** Progress of the running accept, null before it starts */
  progress: Readonly<BulkProgress> | null
  stopping: boolean
}>()

const open = defineModel<boolean>('open', { required: true })

const DESCRIPTION =
  'Each one becomes its decision as Claude proposed it, without edits. If a decision on a target changes while this dialog is open, its proposal is skipped.'

defineEmits<{ confirm: []; stop: [] }>()

const confirmButton = ref<InstanceType<typeof BaseButton> | null>(null)

const acceptable = computed(() => props.proposals.filter(isBulkAcceptable))
const warning = computed(() =>
  outdatedWarning(acceptable.value.filter((item) => item.outdated).length),
)
const skipNote = computed(() => inconclusiveNote(props.proposals.length - acceptable.value.length))
const title = computed(() =>
  props.progress === null
    ? `Accept ${countOf(acceptable.value.length, 'proposal')}?`
    : `Accepting ${countOf(props.progress.total, 'proposal')}`,
)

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
    :title="title"
    :description="progress === null ? DESCRIPTION : undefined"
    :dismissible="progress === null"
    @open-auto-focus="onOpenAutoFocus"
  >
    <BulkProgressPanel
      v-if="progress"
      :words="{ verb: 'Accepting', noun: { singular: 'proposal' } }"
      :progress="progress"
      :stopping="stopping"
      @stop="$emit('stop')"
    />
    <template v-else>
      <CalloutBox v-if="warning" as="p" tone="warning" role="alert">
        {{ warning }}
      </CalloutBox>
      <p v-if="skipNote" class="skip-note">{{ skipNote }}</p>
      <div class="actions">
        <BaseButton @click="open = false">Cancel</BaseButton>
        <BaseButton ref="confirmButton" variant="primary" @click="$emit('confirm')">
          Accept {{ acceptable.length }}
        </BaseButton>
      </div>
    </template>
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
