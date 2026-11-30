<script setup lang="ts">
import BaseButton from '@/components/common/BaseButton.vue'
import RelativeTime from '@/components/common/RelativeTime.vue'
import SectionHeading from '@/components/common/SectionHeading.vue'
import FieldErrors from '@/components/decision/FieldErrors.vue'
import { settingsChangeActor, settingsChangeText } from '@/format/checkSettingsText'
import { useCheckSettingsStore } from '@/stores/checkSettingsStore'

const store = useCheckSettingsStore()
</script>

<template>
  <section class="section" aria-labelledby="settings-changes">
    <SectionHeading id="settings-changes" :level="2">Changes</SectionHeading>
    <ol v-if="store.changes.length > 0" class="changes">
      <li v-for="change in store.changes" :key="change.id" class="change">
        <span class="text">{{ settingsChangeText(change) }}</span>
        <span class="meta"
          >{{ settingsChangeActor(change) }}, <RelativeTime :value="change.at"
        /></span>
      </li>
    </ol>
    <p v-else-if="store.changesError === null" class="hint">Nobody changed these settings yet.</p>
    <FieldErrors
      :messages="
        store.changesError === null ? [] : [`Could not load the changes: ${store.changesError}`]
      "
      role="alert"
    />
    <div v-if="store.changesError !== null || store.hasOlderChanges">
      <BaseButton v-if="store.changesError !== null" @click="store.loadChanges()">Retry</BaseButton>
      <BaseButton v-else @click="store.loadOlderChanges()">Show older changes</BaseButton>
    </div>
  </section>
</template>

<style scoped src="@/components/checkSettings/settingsSection.css"></style>

<style scoped>
.changes {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  border: var(--border-width) solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
  list-style: none;
}

.change {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--space-3);
  padding: var(--space-1-5) var(--space-3);
}

.change + .change {
  border-top: var(--border-width) solid var(--color-border);
}

.text {
  min-width: 0;
  overflow-wrap: anywhere;
}

.meta {
  margin-left: auto;
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}
</style>
