<script setup lang="ts">
import { MODEL_TIERS, type ModelChoice, type ModelTier } from '#core/checkSettings.ts'
import ModelTierRow from '@/components/checkSettings/ModelTierRow.vue'
import type { ModelRow } from '@/components/checkSettings/modelDraft'

defineProps<{
  /** What each tier runs with under the current input */
  resolved: Record<ModelTier, ModelChoice>
  errorsOf: (field: string) => string[]
}>()

const rows = defineModel<Record<ModelTier, ModelRow>>({ required: true })
</script>

<template>
  <table class="model-tiers">
    <thead>
      <tr>
        <th scope="col">Checks of</th>
        <th scope="col">Model</th>
        <th scope="col">Effort</th>
        <th scope="col">Runs with</th>
      </tr>
    </thead>
    <tbody>
      <ModelTierRow
        v-for="tier in MODEL_TIERS"
        :key="tier"
        v-model="rows[tier]"
        :tier="tier"
        :resolved="resolved[tier]"
        :model-errors="errorsOf(`choices.${tier}.model`)"
        :effort-errors="errorsOf(`choices.${tier}.effort`)"
      />
    </tbody>
  </table>
</template>

<style scoped>
.model-tiers {
  width: 100%;
  border-collapse: collapse;
}

th {
  padding: 0 var(--space-3) var(--space-1) 0;
  color: var(--color-text-subtle);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
  text-align: left;
}

/* narrow: one block per tier, the fields name themselves */
@container (max-width: 640px) {
  .model-tiers,
  tbody {
    display: block;
  }

  thead {
    display: none;
  }
}
</style>
