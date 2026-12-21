<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'

import type { DecisionStatus } from '#core/decision.ts'
import BaseDialog from '@/components/common/BaseDialog.vue'
import BulkProgressPanel from '@/components/common/BulkProgressPanel.vue'
import DecisionForm from '@/components/decision/DecisionForm.vue'
import type {
  DecisionFormInitial,
  DecisionFormValue,
} from '@/components/decision/decisionFormModel'
import type { BulkTarget } from '@/components/decision/bulkTargets'
import { targetFindings } from '@/composables/useBulkDecide'
import { useBulkProgress } from '@/composables/useBulkProgress'
import { useDecisionCommands } from '@/composables/useDecisionCommands'
import { FINDING_NOUN } from '@/format/bulkCount'
import type { BulkProgressWords } from '@/format/bulkProgressText'
import { countOf, formatCount } from '@/format/count'

const props = defineProps<{
  targets: BulkTarget[]
  /** Preselected status, none is selected when absent */
  status?: DecisionStatus | null
  /** Starting form values such as status, justification and reason, over the status above */
  prefill?: DecisionFormInitial | null
}>()

const open = defineModel<boolean>('open', { required: true })

const emit = defineEmits<{ done: [] }>()

const WORDS: BulkProgressWords = { verb: 'Deciding', noun: FINDING_NOUN }

const commands = useDecisionCommands()
const { progress, stopping, runOptions, start, end, stop } = useBulkProgress()
const form = ref<InstanceType<typeof DecisionForm> | null>(null)
const error = ref<unknown>(null)
const submitting = computed(() => progress.value !== null)
/** Progress shows from two CVEs on, a single one is one request */
const showProgress = computed(() => submitting.value && props.targets.length > 1)

const initial = computed<DecisionFormInitial>(() => ({
  ...(props.status ? { status: props.status } : {}),
  ...props.prefill,
  scope: 'image',
}))

const allOpen = computed(
  () => props.targets.length === 1 && props.targets[0]?.imageRefs === 'all-open',
)
const images = computed(() =>
  props.targets.reduce(
    (sum, target) => sum + (target.imageRefs === 'all-open' ? 0 : target.imageRefs.length),
    0,
  ),
)
const submitLabel = computed(() =>
  allOpen.value ? 'Decide all' : `Decide ${formatCount(images.value)}`,
)

const title = computed(() =>
  showProgress.value && progress.value !== null
    ? `Deciding ${countOf(progress.value.total, FINDING_NOUN.singular)}`
    : 'Bulk decide',
)

const description = computed(() => {
  if (showProgress.value) {
    return undefined
  }

  if (allOpen.value) {
    return `${props.targets[0]?.vulnId} in every image with an open finding, one decision per image. Images decided already are skipped.`
  }

  const cves = props.targets.map((target) => target.vulnId).join(', ')

  return `${countOf(images.value, 'selected finding')} of ${cves}, one decision per image.`
})

/**
 * Writes the bulk decisions while the dialog shows the progress, and closes it once written or
 * stopped. Only a run to the end emits done, a stopped one leaves the unsent findings checked.
 * A failure shows the form again with its error and the values entered.
 * @param {DecisionFormValue} value - Form values
 * @returns {Promise<void>} - Resolves when written, stopped or failed
 */
const onSubmit = async (value: DecisionFormValue): Promise<void> => {
  error.value = null
  start(props.targets.reduce((sum, target) => sum + targetFindings(target), 0))

  let stopped: boolean

  try {
    stopped = (await commands.bulkDecide(props.targets, value, runOptions)).stopped
  } catch (failure) {
    error.value = failure
    end()
    await nextTick()
    form.value?.focusReason()

    return
  }

  open.value = false
  end()

  if (!stopped) {
    emit('done')
  }
}

/**
 * Focuses the reason instead of the first control when the dialog opens.
 * @param {Event} event - Auto focus event of the dialog
 * @returns {void}
 */
const onOpenAutoFocus = (event: Event): void => {
  event.preventDefault()
  form.value?.focusReason()
}

watch(open, (value) => {
  if (value) {
    error.value = null
  }
})
</script>

<template>
  <BaseDialog
    v-model:open="open"
    :title="title"
    :description="description"
    :dismissible="!submitting"
    @open-auto-focus="onOpenAutoFocus"
  >
    <BulkProgressPanel
      v-if="showProgress && progress"
      :words="WORDS"
      :progress="progress"
      :stopping="stopping"
      @stop="stop"
    />
    <DecisionForm
      v-show="!showProgress"
      ref="form"
      :scope-choice="false"
      :initial="initial"
      :error="error"
      :submitting="submitting"
      :submit-label="submitLabel"
      @submit="onSubmit"
      @cancel="open = false"
    />
  </BaseDialog>
</template>
