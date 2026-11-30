<script setup lang="ts">
import { SETTING_SOURCES, type SettingSource } from '#core/checkSettings.ts'
import RadioChoice from '@/components/decision/RadioChoice.vue'
import { SOURCE_LABELS } from '@/format/checkSettingsText'

const OPTIONS = SETTING_SOURCES.map((value) => ({
  value,
  label: SOURCE_LABELS[value],
}))

const model = defineModel<SettingSource>({ required: true })
</script>

<template>
  <div class="field">
    <span class="label">Which hosts apply</span>
    <RadioChoice
      :model-value="model"
      label="Which hosts apply"
      :options="OPTIONS"
      @update:model-value="(value) => value && (model = value)"
    />
    <p v-if="model === 'worker'" class="hint">
      The worker uses its <code>SIEB_CHECKER_WEB_DOMAINS</code>, or the built-in hosts when that is
      not set. The list below is not sent.
    </p>
    <p v-else class="hint">
      sieb sends the list below with every check. It replaces
      <code>SIEB_CHECKER_WEB_DOMAINS</code> of the worker, also where that one is shorter.
    </p>
  </div>
</template>

<style scoped src="@/components/checkSettings/settingsSection.css"></style>
