<script setup lang="ts">
import { computed } from 'vue'

import type { ModelChoice, ModelTier } from '#core/checkSettings.ts'
import { CLAUDE_EFFORTS, MAX_MODEL_LENGTH } from '#core/claudeModel.ts'
import type { EffortOption, ModelRow } from '@/components/checkSettings/modelDraft'
import SelectField from '@/components/common/SelectField.vue'
import TextField from '@/components/common/TextField.vue'
import { INHERITS, modelChoiceText, WORKER_DEFAULT } from '@/format/checkSettingsText'
import { MODEL_TIER_HINTS, MODEL_TIER_LABELS } from '@/format/checkTierText'
import { useLabelsStore } from '@/stores/labelsStore'

const props = defineProps<{
  tier: ModelTier
  /** What the tier runs with under the current input */
  resolved: ModelChoice
  modelErrors: string[]
  effortErrors: string[]
}>()

const row = defineModel<ModelRow>({ required: true })

const labels = useLabelsStore()
const open = computed(() => (props.tier === 'default' ? WORKER_DEFAULT : INHERITS))
const name = computed(() => MODEL_TIER_LABELS[props.tier])
const options = computed((): { value: EffortOption; label: string }[] => [
  { value: 'inherit', label: open.value },
  ...CLAUDE_EFFORTS.map((value) => ({ value, label: value })),
])
const neverMatches = computed(() => props.tier === 'kev' && labels.kevSource === 'none')
</script>

<template>
  <tr class="model-tier" :data-tier="tier">
    <th scope="row">
      <span class="name">{{ name }}</span>
      <span class="hint">{{ MODEL_TIER_HINTS[tier] }}</span>
      <span v-if="neverMatches" class="hint never">
        Matches nothing: this sieb has no KEV source.
      </span>
    </th>
    <td>
      <TextField
        v-model="row.model"
        :label="`Model, ${name}`"
        label-hidden
        :placeholder="open"
        mono
        :maxlength="MAX_MODEL_LENGTH"
        :errors="modelErrors"
      />
    </td>
    <td>
      <SelectField
        v-model="row.effort"
        :label="`Effort, ${name}`"
        label-hidden
        :options="options"
        :errors="effortErrors"
      />
    </td>
    <td class="resolved"><span class="prefix">Runs with</span> {{ modelChoiceText(resolved) }}</td>
  </tr>
</template>

<style scoped>
th,
td {
  padding: var(--space-2) var(--space-3) var(--space-2) 0;
  border-top: var(--border-width) solid var(--color-border);
  text-align: left;
  vertical-align: top;
}

th {
  width: 34%;
  font-weight: var(--font-weight-regular);
}

.name,
.hint {
  display: block;
}

.name {
  font-weight: var(--font-weight-medium);
}

.hint,
.resolved {
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.never {
  color: var(--color-warning);
}

.resolved {
  padding-right: 0;
  line-height: var(--control-height);
}

.prefix {
  display: none;
}

@container (max-width: 640px) {
  .model-tier {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: var(--space-2);
    padding: var(--space-3) 0;
    border-top: var(--border-width) solid var(--color-border);
  }

  th,
  td {
    width: auto;
    padding: 0;
    border-top: 0;
  }

  th,
  .resolved {
    grid-column: 1 / -1;
  }

  .resolved {
    line-height: inherit;
  }

  .prefix {
    display: inline;
  }
}
</style>
