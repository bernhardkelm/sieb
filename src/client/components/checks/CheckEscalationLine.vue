<script setup lang="ts">
import { RouterLink } from 'vue-router'

import type { CheckView } from '#core/check.ts'
import CheckRef from '@/components/checks/CheckRef.vue'
import PanelLine from '@/components/common/PanelLine.vue'
import { PROPOSAL_PARAM, ROUTE_NAMES } from '@/router/routeNames'

defineProps<{
  check: CheckView
}>()
</script>

<template>
  <PanelLine v-if="check.escalates" label="Escalation" class="check-escalation">
    <span>
      Escalated from
      <CheckRef :check-id="check.escalates.checkId" :stored="check.escalates.stored" />, re-checks
      proposal
      <RouterLink
        :to="{
          name: ROUTE_NAMES.INBOX_PROPOSAL,
          params: { [PROPOSAL_PARAM]: String(check.escalates.proposalId) },
        }"
        >#{{ check.escalates.proposalId }}</RouterLink
      >
    </span>
  </PanelLine>
  <PanelLine v-else-if="check.escalatedTo !== null" label="Escalation" class="check-escalation">
    <span>
      Unsure, escalated to <CheckRef :check-id="check.escalatedTo" /> with a stronger model or more
      effort
    </span>
  </PanelLine>
</template>
