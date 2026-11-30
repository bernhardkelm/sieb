<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue'

import EscalationFields from '@/components/checkSettings/EscalationFields.vue'
import ModelTierTable from '@/components/checkSettings/ModelTierTable.vue'
import SettingsActions from '@/components/checkSettings/SettingsActions.vue'
import CalloutBox from '@/components/common/CalloutBox.vue'
import SectionHeading from '@/components/common/SectionHeading.vue'
import { useModelSettings } from '@/composables/useModelSettings'
import { useCheckSettingsStore } from '@/stores/checkSettingsStore'
import { useLabelsStore } from '@/stores/labelsStore'

const store = useCheckSettingsStore()
const labels = useLabelsStore()
const form = useModelSettings()
const { draft, dirty, resolved, saving, conflict, failure } = form
const element = ref<HTMLFormElement | null>(null)

/**
 * Saves the form and focuses the first refused field.
 * @returns {Promise<void>}
 */
const submit = async (): Promise<void> => {
  if (await form.save()) {
    return
  }

  await nextTick()
  element.value?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
}

/**
 * Loads the stored settings and drops the input.
 * @returns {Promise<void>}
 */
const reload = async (): Promise<void> => {
  await store.load()
  form.discard()
}

onMounted(() => {
  void labels.ensureLoaded()
})

defineExpose({ dirty })
</script>

<template>
  <form
    ref="element"
    class="section"
    novalidate
    aria-labelledby="settings-model"
    @submit.prevent="submit"
  >
    <SectionHeading id="settings-model" :level="2">Model and effort</SectionHeading>
    <div v-if="draft !== null && resolved !== null" class="card">
      <p class="hint">
        sieb sorts a check by the risk of its finding when it starts, into the first tier that
        matches. A model is an alias such as <code>opus</code> or <code>sonnet</code>, or a model
        id. What a tier leaves open comes from Default. Initially every check runs on
        <code>opus</code>, with <code>xhigh</code> effort for KEV, <code>medium</code> for Rest and
        <code>high</code> for the others. What Default leaves open comes from the worker's
        <code>SIEB_CHECKER_MODEL</code> and <code>SIEB_CHECKER_EFFORT</code>, without them from the
        account and from Claude Code.
      </p>
      <CalloutBox tone="warning">
        <p>
          Compare a cheaper model with Opus on your own findings before you set it on a tier. A
          wrong "Not affected" mutes the alert once it is accepted, and the escalation only repeats
          inconclusive and low-confidence results.
        </p>
      </CalloutBox>
      <ModelTierTable v-model="draft.rows" :resolved="resolved" :errors-of="form.errorsOf" />
      <EscalationFields v-model="draft.escalation" :errors-of="form.errorsOf" />
      <SettingsActions
        subject="model and effort"
        :dirty="dirty"
        :saving="saving"
        :conflict="conflict"
        :failure="failure"
        @discard="form.discard()"
        @reload="reload"
      />
    </div>
  </form>
</template>

<style scoped src="@/components/checkSettings/settingsSection.css"></style>

<style scoped>
.card {
  container-type: inline-size;
}
</style>
