<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'

import { isWildcardHost } from '#core/webHosts/webHostSyntax.ts'
import AddHostField from '@/components/checkSettings/AddHostField.vue'
import BuiltInHostList from '@/components/checkSettings/BuiltInHostList.vue'
import HostSourceField from '@/components/checkSettings/HostSourceField.vue'
import OwnHostList from '@/components/checkSettings/OwnHostList.vue'
import PrivateAccessDialog from '@/components/checkSettings/PrivateAccessDialog.vue'
import SettingsActions from '@/components/checkSettings/SettingsActions.vue'
import UnconfirmedHostsNotice from '@/components/checkSettings/UnconfirmedHostsNotice.vue'
import WebHostWarning from '@/components/checkSettings/WebHostWarning.vue'
import WildcardWarning from '@/components/checkSettings/WildcardWarning.vue'
import SectionHeading from '@/components/common/SectionHeading.vue'
import FieldErrors from '@/components/decision/FieldErrors.vue'
import { useWebHostSettings } from '@/composables/useWebHostSettings'
import { useCheckSettingsStore } from '@/stores/checkSettingsStore'

const store = useCheckSettingsStore()
const form = useWebHostSettings()
const { source, disabled, own, entry, entryErrors, dirty, saving, conflict, failure } = form
const { ownErrors, listErrors, unconfirmed, question, confirmOpen } = form
const field = ref<InstanceType<typeof AddHostField> | null>(null)

const workerDecides = computed(() => source.value === 'worker')
const privateAccess = computed(() => store.settings?.privateAccess === true)
const wildcards = computed(() =>
  [...own.value, entry.value.trim()].filter((host) => isWildcardHost(host)),
)

/**
 * Saves the form and focuses the host field when its text is refused.
 * @returns {Promise<void>}
 */
const submit = async (): Promise<void> => {
  if (await form.save()) {
    return
  }

  await nextTick()

  if (entryErrors.value.length > 0) {
    field.value?.focus()
  }
}

/**
 * Loads the stored settings and drops the input.
 * @returns {Promise<void>}
 */
const reload = async (): Promise<void> => {
  await store.load()
  form.discard()
}

defineExpose({ dirty })
</script>

<template>
  <form class="section" novalidate aria-labelledby="settings-hosts" @submit.prevent="submit">
    <SectionHeading id="settings-hosts" :level="2">Web hosts</SectionHeading>
    <div class="card">
      <p class="hint">
        The hosts Claude may open with WebFetch during a check. The list is a rule inside Claude
        Code, the NetworkPolicy of the worker stays the boundary. WebSearch is not limited by it.
      </p>
      <WebHostWarning :private-access="privateAccess" />
      <UnconfirmedHostsNotice
        v-if="unconfirmed.length > 0"
        :hosts="unconfirmed"
        :busy="saving"
        @confirm="form.confirmStored()"
      />
      <HostSourceField v-model="source" />
      <div class="field">
        <span class="label">Own hosts</span>
        <OwnHostList
          :hosts="own"
          :stored="store.settings?.webHosts.own ?? []"
          :unconfirmed="unconfirmed"
          :errors="ownErrors"
          :disabled="workerDecides"
          @remove="form.remove"
        />
      </div>
      <AddHostField
        v-if="!workerDecides"
        ref="field"
        v-model="entry"
        :errors="entryErrors"
        @add="form.add()"
      />
      <WildcardWarning :hosts="wildcards" />
      <BuiltInHostList :off="disabled" :disabled="workerDecides" @toggle="form.toggle" />
      <FieldErrors :messages="listErrors" role="alert" />
      <SettingsActions
        subject="web hosts"
        :dirty="dirty"
        :saving="saving"
        :conflict="conflict"
        :failure="failure"
        @discard="form.discard()"
        @reload="reload"
      />
    </div>
    <PrivateAccessDialog
      v-model:open="confirmOpen"
      :question="question"
      :busy="saving"
      @confirm="form.confirm()"
    />
  </form>
</template>

<style scoped src="@/components/checkSettings/settingsSection.css"></style>
