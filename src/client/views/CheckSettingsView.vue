<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import ChecksDisabled from '@/components/checks/ChecksDisabled.vue'
import ModelSettingsForm from '@/components/checkSettings/ModelSettingsForm.vue'
import SettingsChangeLog from '@/components/checkSettings/SettingsChangeLog.vue'
import WebHostSettingsForm from '@/components/checkSettings/WebHostSettingsForm.vue'
import DraftGuardDialog from '@/components/common/DraftGuardDialog.vue'
import LoadState from '@/components/common/LoadState.vue'
import type { LeavesDraft } from '@/composables/useDraftGuard'
import { useChecksStore } from '@/stores/checksStore'
import { useCheckSettingsStore } from '@/stores/checkSettingsStore'

const checks = useChecksStore()
const store = useCheckSettingsStore()
const models = ref<InstanceType<typeof ModelSettingsForm> | null>(null)
const hosts = ref<InstanceType<typeof WebHostSettingsForm> | null>(null)
const dirty = computed(() => models.value?.dirty === true || hosts.value?.dirty === true)

/**
 * Returns whether a navigation leaves this page, a panel opened over it does not.
 * @param {Parameters<LeavesDraft>[0]} to - Target location
 * @param {Parameters<LeavesDraft>[1]} from - Current location
 * @returns {boolean} - True for another page
 */
const leavesPage: LeavesDraft = (to, from) => to.name !== from.name

onMounted(() => {
  void store.load()
})
</script>

<template>
  <div class="check-settings-view">
    <ChecksDisabled v-if="checks.loaded && !checks.enabled" />
    <LoadState
      v-else-if="!store.loaded"
      subject="the settings"
      :error="store.error"
      @retry="store.load()"
    />
    <template v-else>
      <p class="intro">
        What every Auto-check runs with, for all users of this sieb. A change applies from the next
        check on, a running check keeps what it started with.
      </p>
      <ModelSettingsForm ref="models" />
      <WebHostSettingsForm ref="hosts" />
      <SettingsChangeLog />
      <DraftGuardDialog
        :dirty="dirty"
        :leaves="leavesPage"
        title="Discard the unsaved settings?"
        description="The changes you made on this page are not saved and would be lost."
      />
    </template>
  </div>
</template>

<style scoped>
.check-settings-view {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
  max-width: var(--content-max-width);
  padding: var(--space-4);
}

.intro {
  max-width: var(--prose-max-width);
  color: var(--color-text-muted);
}
</style>
