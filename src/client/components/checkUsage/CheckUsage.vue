<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import { RouterLink } from 'vue-router'

import LimitFacts from '@/components/checkUsage/LimitFacts.vue'
import UsageWindowTable from '@/components/checkUsage/UsageWindowTable.vue'
import LoadState from '@/components/common/LoadState.vue'
import SectionHeading from '@/components/common/SectionHeading.vue'
import { ROUTE_NAMES } from '@/router/routeNames'
import { useCheckUsageStore } from '@/stores/checkUsageStore'

const usage = useCheckUsageStore()
let release: (() => void) | null = null

onMounted(() => {
  release = usage.show()
})

onBeforeUnmount(() => {
  release?.()
})
</script>

<template>
  <section class="check-section" aria-labelledby="checks-usage">
    <SectionHeading id="checks-usage" :level="2">
      Usage
      <template #aside>
        <RouterLink :to="{ name: ROUTE_NAMES.CHECK_SETTINGS }">Auto-check settings</RouterLink>
      </template>
    </SectionHeading>
    <div class="usage">
      <LoadState
        v-if="usage.overview === null"
        subject="usage"
        :error="usage.error"
        @retry="usage.refresh()"
      />
      <template v-else>
        <UsageWindowTable :windows="usage.overview.windows" />
        <LimitFacts :signal="usage.overview.limits" />
        <p class="note">
          Checks of all users. Cancelled checks and runs a limit stopped count as usage, not as
          checks. The cost is an API-equivalent estimate: billed as such with an API key, counted
          against plan limits with a subscription. Other use of the subscription is not in here, the
          usage page of Claude shows the exact share.
        </p>
      </template>
    </div>
  </section>
</template>

<style scoped src="@/components/checks/checkSection.css"></style>

<style scoped src="@/components/checkUsage/usageCard.css"></style>
