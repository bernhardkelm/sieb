<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'

import BaseDialog from '@/components/common/BaseDialog.vue'
import BulkProgressPanel from '@/components/common/BulkProgressPanel.vue'
import RejectReasonForm from '@/components/proposals/RejectReasonForm.vue'
import type { BulkProgress } from '@/composables/useBulkProgress'
import { countOf } from '@/format/count'

const props = defineProps<{
  /** Proposals the reason goes to */
  count: number
  /** Progress of the running reject, null before it starts */
  progress: Readonly<BulkProgress> | null
  stopping: boolean
  /** Failure of the last reject, validation errors of the reason are shown */
  error: unknown
}>()

const open = defineModel<boolean>('open', { required: true })

defineEmits<{ confirm: [reason: string]; stop: [] }>()

const DESCRIPTION =
  'Every selected proposal gets this reason. Claude reads it back when it lists its proposals, so say what is wrong or missing.'

const form = ref<InstanceType<typeof RejectReasonForm> | null>(null)

watch(
  () => props.progress === null,
  async (idle, wasIdle) => {
    if (idle && !wasIdle && open.value) {
      await nextTick()
      form.value?.focus()
    }
  },
)
</script>

<template>
  <BaseDialog
    v-model:open="open"
    :title="
      progress === null
        ? `Reject ${countOf(count, 'proposal')}?`
        : `Rejecting ${countOf(progress.total, 'proposal')}`
    "
    :description="progress === null ? DESCRIPTION : undefined"
    :dismissible="progress === null"
  >
    <BulkProgressPanel
      v-if="progress"
      :words="{ verb: 'Rejecting', noun: { singular: 'proposal' } }"
      :progress="progress"
      :stopping="stopping"
      @stop="$emit('stop')"
    />
    <RejectReasonForm
      v-show="progress === null"
      ref="form"
      :busy="progress !== null"
      :error="error"
      :submit-label="`Reject ${count}`"
      submit-variant="danger"
      @confirm="$emit('confirm', $event)"
      @cancel="open = false"
    />
  </BaseDialog>
</template>
