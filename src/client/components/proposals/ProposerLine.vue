<script setup lang="ts">
import { computed } from 'vue'

import type { ProposalView } from '#core/proposalView.ts'
import CheckRef from '@/components/checks/CheckRef.vue'
import { checkRunText } from '@/format/checkRunText'
import { proposalClientLabel } from '@/format/proposalClientLabel'

const props = defineProps<{
  proposal: Pick<ProposalView, 'proposedBy' | 'clientKind' | 'agent' | 'clientLabel' | 'check'>
}>()

const label = computed(() => proposalClientLabel(props.proposal))
const check = computed(() => props.proposal.check)
const run = computed(() => (check.value?.run ? checkRunText(check.value.run) : ''))
</script>

<template>
  <span class="proposer-line"
    >Proposed by {{ proposal.proposedBy }} via
    <CheckRef v-if="check" :check-id="check.id" :stored="check.stored">{{ label }}</CheckRef
    ><template v-else>{{ label }}</template><template v-if="run !== ''"> ({{ run }})</template
    ><template v-if="check && check.escalatedFrom !== null"
      >, escalated from <CheckRef :check-id="check.escalatedFrom" /></template
    ><template v-else-if="check && check.escalatedTo !== null"
      >, escalated to <CheckRef :check-id="check.escalatedTo" /></template
  ></span>
</template>
