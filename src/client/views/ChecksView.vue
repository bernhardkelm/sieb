<script setup lang="ts">
import { ref } from 'vue'
import { RouterLink, RouterView } from 'vue-router'

import CheckPauseNotice from '@/components/checks/CheckPauseNotice.vue'
import CheckHistory from '@/components/checks/CheckHistory.vue'
import CheckQueue from '@/components/checks/CheckQueue.vue'
import ChecksDisabled from '@/components/checks/ChecksDisabled.vue'
import RunningChecks from '@/components/checks/RunningChecks.vue'
import CheckUsage from '@/components/checkUsage/CheckUsage.vue'
import UsageActivity from '@/components/checkUsage/UsageActivity.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadState from '@/components/common/LoadState.vue'
import { useChecksController } from '@/composables/useChecksController'
import { useChecksPage } from '@/composables/useChecksPage'
import { ROUTE_NAMES } from '@/router/routeNames'
import { useChecksStore } from '@/stores/checksStore'

const checks = useChecksStore()
const { empty, confirmOpen, confirmText, cancelling, requestCancel, confirmCancel } =
  useChecksPage()

const history = ref<InstanceType<typeof CheckHistory> | null>(null)
const { filters, rows, sort, currentKey, panels, select, resetSort } = useChecksController(
  () => history.value?.focusSearch(),
  () => confirmOpen.value,
)
</script>

<template>
  <div class="checks-view">
    <LoadState
      v-if="!checks.loaded"
      subject="checks"
      :error="checks.error"
      @retry="checks.refresh()"
    />
    <ChecksDisabled v-else-if="!checks.enabled" class="page" />
    <EmptyState v-else-if="empty" class="page" title="No checks yet">
      Pick Auto-check on a finding of a public image, or of one a credential on the Access page
      covers, in its panel or for selected rows in Triage. Claude checks each finding on its own and
      files a proposal to the Inbox.
      <template #actions>
        <p v-if="!checks.workerOnline" class="offline">The worker is offline right now.</p>
        <RouterLink :to="{ name: ROUTE_NAMES.CHECK_SETTINGS }">Auto-check settings</RouterLink>
      </template>
    </EmptyState>
    <template v-else>
      <div class="page overview">
        <div class="open">
          <CheckPauseNotice
            v-if="checks.pause"
            :pause="checks.pause"
            :running="checks.running.length"
          />
          <RunningChecks
            :checks="checks.running"
            :concurrency="checks.concurrency"
            :worker-online="checks.workerOnline"
            :paused="checks.pause !== null"
            @cancel="requestCancel"
          />
          <CheckQueue :checks="checks.queued" @cancel="requestCancel" />
        </div>
        <CheckUsage />
        <UsageActivity class="activity" />
      </div>
      <CheckHistory
        ref="history"
        v-model:filters="filters"
        :rows="rows"
        :sort="sort"
        :current-key="currentKey"
        @select="select"
        @reset-sort="resetSort"
      />
    </template>
    <ConfirmDialog
      v-model:open="confirmOpen"
      title="Cancel this running check?"
      :description="confirmText"
      confirm-label="Cancel check"
      cancel-label="Keep running"
      :busy="cancelling"
      @confirm="confirmCancel"
    />
    <RouterView v-if="!checks.loaded || checks.enabled" v-slot="{ Component }">
      <component :is="Component" @close="panels.close" @cancel="requestCancel" />
    </RouterView>
  </div>
</template>

<style scoped>
.page {
  padding: var(--space-4);
}

.offline {
  color: var(--color-warning);
}

.overview > *,
.open {
  min-width: 0;
}

.overview,
.open {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
  min-width: 0;
}

@media (min-width: 1200px) {
  .overview {
    display: grid;
    grid-template-columns: minmax(0, 1fr) calc(var(--space-base) * 105);
    align-items: start;
  }

  .activity {
    grid-column: 1 / -1;
  }
}
</style>
