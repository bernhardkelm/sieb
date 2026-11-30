<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

import type { CheckDetail } from '#core/check.ts'
import CheckEscalationLine from '@/components/checks/CheckEscalationLine.vue'
import CheckFinding from '@/components/checks/CheckFinding.vue'
import PanelLine from '@/components/common/PanelLine.vue'
import { proposalStateLabel } from '@/components/proposals/proposalText'
import VerdictChip from '@/components/proposals/VerdictChip.vue'
import { PROPOSAL_PARAM, ROUTE_NAMES } from '@/router/routeNames'

const props = defineProps<{
  check: CheckDetail
}>()

const proposal = computed(() => {
  const { proposalId: id, proposalVerdict: verdict, proposalState: state } = props.check

  return id === null || verdict === null || state === null
    ? null
    : {
        id,
        verdict,
        label: proposalStateLabel({ verdict, state }),
        to: { name: ROUTE_NAMES.INBOX_PROPOSAL, params: { [PROPOSAL_PARAM]: String(id) } },
      }
})
</script>

<template>
  <div class="check-subject">
    <PanelLine label="Finding"><CheckFinding :check="check" /></PanelLine>
    <PanelLine v-if="proposal" label="Proposal">
      <RouterLink :to="proposal.to">#{{ proposal.id }}</RouterLink>
      <VerdictChip :verdict="proposal.verdict" />
      <span class="state">{{ proposal.label }}</span>
    </PanelLine>
    <PanelLine v-else-if="check.state === 'done'" label="Proposal">
      <span class="state">Claude filed none</span>
    </PanelLine>
    <CheckEscalationLine :check="check" />
  </div>
</template>

<style scoped>
.check-subject {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.state {
  color: var(--color-text-muted);
}
</style>
