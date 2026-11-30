<script setup lang="ts">
import { CLAUDE_EFFORTS, MAX_MODEL_LENGTH } from '#core/claudeModel.ts'
import type { ModelDraft } from '@/components/checkSettings/modelDraft'
import SelectField from '@/components/common/SelectField.vue'
import TextField from '@/components/common/TextField.vue'
import FieldErrors from '@/components/decision/FieldErrors.vue'

defineProps<{
  errorsOf: (field: string) => string[]
}>()

const escalation = defineModel<ModelDraft['escalation']>({ required: true })

const EFFORT_OPTIONS = CLAUDE_EFFORTS.map((value) => ({ value, label: value }))
</script>

<template>
  <fieldset class="escalation">
    <legend class="label">Escalation</legend>
    <label class="switch">
      <input v-model="escalation.enabled" type="checkbox" />
      <span>Check once more with a stronger model or more effort when the result is unsure</span>
    </label>
    <FieldErrors :messages="errorsOf('escalation.enabled')" />
    <div class="pair">
      <TextField
        v-model="escalation.model"
        label="Escalation model"
        mono
        :maxlength="MAX_MODEL_LENGTH"
        :errors="errorsOf('escalation.model')"
      />
      <SelectField
        v-model="escalation.effort"
        label="Escalation effort"
        :options="EFFORT_OPTIONS"
        :errors="errorsOf('escalation.effort')"
      />
    </div>
    <p class="hint">
      Applies to a check that filed an inconclusive proposal or one of low confidence, and that ran
      on a model other than Opus set above, or on Opus with a lower effort set above while the
      escalation model is Opus too. Its second proposal replaces the first one while nobody decided.
      What the worker chose is never escalated.
    </p>
  </fieldset>
</template>

<style scoped src="@/components/checkSettings/settingsSection.css"></style>

<style scoped>
.escalation {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

legend {
  padding: 0;
}

.switch {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1-5);
  min-height: var(--control-height);
}

.switch input {
  flex: none;
  margin: 0;
  accent-color: var(--color-accent);
}

.pair {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-3);
}
</style>
