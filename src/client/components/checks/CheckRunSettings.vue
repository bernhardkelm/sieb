<script setup lang="ts">
import type { CheckRunSettings } from '#core/checkRunSettings.ts'
import type { CheckTier } from '#core/checkTier.ts'
import CheckWebHosts from '@/components/checks/CheckWebHosts.vue'
import FactItem from '@/components/common/FactItem.vue'
import FactList from '@/components/common/FactList.vue'
import SectionHeading from '@/components/common/SectionHeading.vue'
import { runSettingText, settingSourceText } from '@/format/checkRunSettingsText'
import { TIER_LABELS } from '@/format/checkTierText'

withDefaults(
  defineProps<{
    settings: CheckRunSettings
    /** Tier of the finding when the check started, null when not recorded */
    tier?: CheckTier | null
    /** Whether the escalation pair applied instead of the pair of the tier */
    escalated?: boolean
  }>(),
  { tier: null, escalated: false },
)
</script>

<template>
  <section class="section" aria-labelledby="check-settings">
    <SectionHeading id="check-settings">Settings</SectionHeading>
    <FactList>
      <FactItem v-if="tier" label="Tier">
        {{ TIER_LABELS[tier] }}
        <span v-if="escalated" class="source">ran with the escalation pair</span>
      </FactItem>
      <FactItem label="Requested model">
        {{ runSettingText(settings.model, settings.confirmed, 'account default') }}
        <span class="source">{{ settingSourceText(settings.model.source) }}</span>
      </FactItem>
      <FactItem label="Effort">
        {{ runSettingText(settings.effort, settings.confirmed, "Claude Code's default") }}
        <span class="source">{{ settingSourceText(settings.effort.source) }}</span>
      </FactItem>
    </FactList>
    <CheckWebHosts v-if="settings.webHosts" :hosts="settings.webHosts" />
    <FactList v-else>
      <FactItem label="Web hosts">
        not reported <span class="source">{{ settingSourceText('worker') }}</span>
      </FactItem>
    </FactList>
    <p v-if="!settings.confirmed" class="source">
      What sieb sent with the check, the worker has not confirmed it.
    </p>
  </section>
</template>

<style scoped src="@/components/layout/panelSection.css"></style>

<style scoped>
.source {
  color: var(--color-text-subtle);
  font-size: var(--font-size-xs);
}
</style>
