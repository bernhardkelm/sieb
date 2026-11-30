<script setup lang="ts">
import { computed } from 'vue'

import CheckReply from '@/components/checks/CheckReply.vue'
import CheckRunSettings from '@/components/checks/CheckRunSettings.vue'
import CheckStatus from '@/components/checks/CheckStatus.vue'
import CheckSubject from '@/components/checks/CheckSubject.vue'
import CheckTimes from '@/components/checks/CheckTimes.vue'
import CheckUsageFacts from '@/components/checks/CheckUsageFacts.vue'
import CheckWorkspace from '@/components/checks/CheckWorkspace.vue'
import type { CheckView } from '#core/check.ts'
import CloseButton from '@/components/common/CloseButton.vue'
import CopyButton from '@/components/common/CopyButton.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import LoadState from '@/components/common/LoadState.vue'
import { useCheckPanel } from '@/composables/useCheckPanel'
import { checkNotFoundText } from '@/format/checkText'
import { useCheckDetailStore } from '@/stores/checkDetailStore'
import { useChecksStore } from '@/stores/checksStore'

const props = defineProps<{
  checkId: number
}>()

const emit = defineEmits<{ close: []; cancel: [check: CheckView] }>()

const store = useCheckDetailStore()
const checks = useChecksStore()
const { panel, onKeydown } = useCheckPanel(
  () => props.checkId,
  () => emit('close'),
)

const notFound = computed(() =>
  store.notFound ? checkNotFoundText(props.checkId, checks.retentionDays) : null,
)
</script>

<template>
  <aside
    ref="panel"
    class="check-panel side-panel"
    tabindex="-1"
    :aria-label="`Check #${checkId}`"
    data-shortcut-scope="panel"
    :aria-busy="store.loading"
    @keydown="onKeydown"
  >
    <header class="header">
      <h2 class="title">Check #{{ checkId }}</h2>
      <span v-if="store.detail" class="vuln-id">{{ store.detail.vulnId }}</span>
      <CopyButton v-if="store.detail" :value="store.detail.vulnId" label="Copy CVE ID" />
      <LoadingSpinner v-if="store.loading" />
      <CloseButton label="Close check" @click="emit('close')" />
    </header>
    <div v-if="store.detail" class="body">
      <CheckStatus :check="store.detail" @cancel="emit('cancel', store.detail)" />
      <CheckSubject :check="store.detail" />
      <CheckTimes :check="store.detail" />
      <CheckWorkspace :check="store.detail" />
      <CheckRunSettings
        v-if="store.detail.settings"
        :settings="store.detail.settings"
        :tier="store.detail.tier"
        :escalated="store.detail.escalates !== null"
      />
      <CheckUsageFacts v-if="store.detail.usage" :usage="store.detail.usage" />
      <CheckReply v-if="store.detail.reply" :reply="store.detail.reply" />
    </div>
    <LoadState
      v-else
      subject="the check"
      :error="store.error"
      :not-found="notFound"
      @retry="store.reload()"
    />
  </aside>
</template>

<style scoped src="@/components/layout/sidePanel.css"></style>

<style scoped>
.title {
  flex: none;
  font-size: var(--font-size-md);
}
</style>
